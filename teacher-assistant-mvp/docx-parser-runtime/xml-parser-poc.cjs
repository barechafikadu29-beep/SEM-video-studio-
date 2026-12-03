'use strict';

// Experimental XML parser adapter. This is deliberately not imported by the
// production DOCX worker and is not an approved upload parser.
const { TextDecoder } = require('node:util');
const { DOMParser } = require('@xmldom/xmldom');
const { guardXmlResources } = require('./xml-resource-guard.cjs');

const DEFAULT_MAX_XML_BYTES = 2 * 1024 * 1024;

const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/';

function isXml10Character(codePoint) {
  return codePoint === 0x9 || codePoint === 0xa || codePoint === 0xd ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff);
}

function validateEntityReferences(source) {
  const allowedNames = new Set(['amp', 'apos', 'gt', 'lt', 'quot']);
  const references = /&([^;\s<&]+);/g;
  let match;
  while ((match = references.exec(source)) !== null) {
    const name = match[1];
    if (name[0] !== '#') {
      if (!allowedNames.has(name)) {
        const error = new Error('Only predefined XML entities are permitted.');
        error.code = 'XML_ENTITY_FORBIDDEN';
        throw error;
      }
      continue;
    }
    const numeric = name[1] === 'x' || name[1] === 'X'
      ? Number.parseInt(name.slice(2), 16)
      : Number.parseInt(name.slice(1), 10);
    const syntaxValid = name[1] === 'x' || name[1] === 'X'
      ? /^#x[0-9a-fA-F]+$/i.test(name)
      : /^#[0-9]+$/.test(name);
    if (!syntaxValid || !Number.isInteger(numeric) || !isXml10Character(numeric)) {
      const error = new Error('XML character reference is outside the XML 1.0 Char production.');
      error.code = 'XML_INVALID_CHARACTER_REFERENCE';
      throw error;
    }
  }
}

function validateNamespaceBindings(document) {
  const pending = [document.documentElement];
  while (pending.length) {
    const element = pending.pop();
    if (element.prefix && !element.namespaceURI) {
      const error = new Error('Prefixed element has no namespace binding.');
      error.code = 'XML_INVALID_NAMESPACE';
      throw error;
    }
    if (element.prefix === 'xml' && element.namespaceURI !== XML_NAMESPACE) {
      const error = new Error('The xml prefix has a reserved namespace binding.');
      error.code = 'XML_INVALID_NAMESPACE';
      throw error;
    }
    if (element.prefix === 'xmlns' || element.namespaceURI === XMLNS_NAMESPACE) {
      const error = new Error('The xmlns namespace is reserved for declarations.');
      error.code = 'XML_INVALID_NAMESPACE';
      throw error;
    }
    for (let i = 0; i < element.attributes.length; i++) {
      const attribute = element.attributes.item(i);
      if (attribute.name.startsWith('xmlns:') && attribute.value === '') {
        const error = new Error('Prefixed namespace undeclaration is not supported.');
        error.code = 'XML_INVALID_NAMESPACE';
        throw error;
      }
      if (attribute.name === 'xmlns:xml' && attribute.value !== XML_NAMESPACE) {
        const error = new Error('The xml prefix must retain its reserved namespace URI.');
        error.code = 'XML_INVALID_NAMESPACE';
        throw error;
      }
      if (attribute.prefix && attribute.prefix !== 'xmlns' && !attribute.namespaceURI) {
        const error = new Error('Prefixed attribute has no namespace binding.');
        error.code = 'XML_INVALID_NAMESPACE';
        throw error;
      }
    }
    for (let child = element.lastChild; child; child = child.previousSibling) {
      if (child.nodeType === 1) pending.push(child);
    }
  }
}

function parseXmlPart(buffer, options = {}) {
  const maxXmlBytes = options.maxXmlBytes === undefined
    ? DEFAULT_MAX_XML_BYTES
    : options.maxXmlBytes;

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const error = new Error('XML input must be a non-empty Buffer.');
    error.code = 'INVALID_XML_INPUT';
    throw error;
  }
  if (!Number.isSafeInteger(maxXmlBytes) || maxXmlBytes < 1 ||
      buffer.length > maxXmlBytes) {
    const error = new Error('XML part exceeds the configured byte limit.');
    error.code = 'XML_SIZE_LIMIT';
    throw error;
  }

  let source;
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    const error = new Error('XML part is not valid UTF-8.');
    error.code = 'INVALID_XML_ENCODING';
    throw error;
  }

  // DOCX package XML does not need DTDs. Reject every DOCTYPE declaration,
  // including external identifiers and internal entity subsets, before parse.
  // This conservative substring check may also reject the token in comments;
  // false rejection is preferable to interpreting a DTD from an untrusted file.
  if (source.includes('<!DOCTYPE')) {
    const error = new Error('DOCTYPE declarations are not permitted in DOCX XML parts.');
    error.code = 'XML_DOCTYPE_FORBIDDEN';
    throw error;
  }

  validateEntityReferences(source);
  guardXmlResources(source, options.resourceLimits);

  const parser = new DOMParser({
    locator: false,
    onError(level, message) {
      const error = new Error('XML parser reported ' + level + ': ' + String(message).slice(0, 240));
      error.code = 'XML_NOT_WELL_FORMED';
      throw error;
    }
  });

  let document;
  try {
    document = parser.parseFromString(source, 'application/xml');
  } catch (cause) {
    const error = new Error('XML part failed strict parsing.');
    error.code = 'XML_NOT_WELL_FORMED';
    error.cause = cause;
    throw error;
  }

  if (!document || !document.documentElement) {
    const error = new Error('XML part has no document element.');
    error.code = 'XML_NOT_WELL_FORMED';
    throw error;
  }
  validateNamespaceBindings(document);
  return document;
}

module.exports = { parseXmlPart, DEFAULT_MAX_XML_BYTES };
