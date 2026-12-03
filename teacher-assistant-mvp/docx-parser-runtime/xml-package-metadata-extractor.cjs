'use strict';

// Experimental OPC package metadata reader. It parses metadata only; it does
// not open ZIP entries, extract parts, or fetch relationship targets.
const { parseXmlPart } = require('./xml-parser-poc.cjs');
const { parseRelationshipsPart } = require('./xml-relationships-extractor.cjs');
const { resolveInternalTarget } = require('../docx-opc-relationships.cjs');

const CONTENT_TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const OFFICE_DOCUMENT_RELATIONSHIP_TYPES = new Set([
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
  'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument'
]);
const DOCX_MAIN_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const MAX_CONTENT_TYPE_ENTRIES = 2000;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function parseContentTypesPart(xmlBuffer, options = {}) {
  const document = parseXmlPart(xmlBuffer, options);
  const root = document.documentElement;
  if (!root || root.nodeType !== 1 ||
      root.localName !== 'Types' || root.namespaceURI !== CONTENT_TYPES_NS) {
    fail('INVALID_CONTENT_TYPES_ROOT', 'The XML root is not an OPC content types part.');
  }

  const defaults = new Map();
  const overrides = new Map();
  let count = 0;

  for (let child = root.firstChild; child; child = child.nextSibling) {
    if (child.nodeType !== 1) continue;
    count += 1;
    if (count > MAX_CONTENT_TYPE_ENTRIES) {
      fail('CONTENT_TYPE_COUNT_LIMIT', 'Content type entry count exceeds its configured limit.');
    }

    if (child.namespaceURI !== CONTENT_TYPES_NS) {
      fail('UNSUPPORTED_CONTENT_TYPE_ELEMENT', 'Content type entry uses an unexpected namespace.');
    }

    if (child.localName === 'Default') {
      const extension = child.getAttribute('Extension');
      const contentType = child.getAttribute('ContentType');
      if (!/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/.test(extension) ||
          !/^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(contentType)) {
        fail('INVALID_CONTENT_TYPE_DEFAULT', 'Default content type entry is malformed.');
      }
      const key = extension.toLowerCase();
      if (defaults.has(key)) {
        fail('DUPLICATE_CONTENT_TYPE_DEFAULT', 'Default extensions must be unique.');
      }
      defaults.set(key, contentType);
      continue;
    }

    if (child.localName === 'Override') {
      const partName = child.getAttribute('PartName');
      const contentType = child.getAttribute('ContentType');
      if (typeof partName !== 'string' || !partName.startsWith('/') ||
          partName.startsWith('//') || !/^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(contentType)) {
        fail('INVALID_CONTENT_TYPE_OVERRIDE', 'Override content type entry is malformed.');
      }
      const canonicalPartName = resolveInternalTarget('', partName.slice(1), 'Internal');
      if (overrides.has(canonicalPartName)) {
        fail('DUPLICATE_CONTENT_TYPE_OVERRIDE', 'Override part names must be unique.');
      }
      overrides.set(canonicalPartName, contentType);
      continue;
    }

    fail('UNSUPPORTED_CONTENT_TYPE_ELEMENT', 'Content type part contains an unsupported element.');
  }

  return Object.freeze({ defaults, overrides, count });
}

function contentTypeForPart(partName, contentTypes) {
  if (contentTypes.overrides.has(partName)) return contentTypes.overrides.get(partName);
  const extension = partName.includes('.') ? partName.slice(partName.lastIndexOf('.') + 1).toLowerCase() : '';
  return contentTypes.defaults.get(extension) || null;
}

function resolveMainDocumentPart(rootRelationshipsXml, contentTypesXml, options = {}) {
  const relationships = parseRelationshipsPart(rootRelationshipsXml, options);
  const officeDocumentRelationships = Array.from(relationships.values()).filter(
    relationship => OFFICE_DOCUMENT_RELATIONSHIP_TYPES.has(relationship.type)
  );
  if (officeDocumentRelationships.length !== 1) {
    fail('INVALID_OFFICE_DOCUMENT_RELATIONSHIP', 'Package must contain exactly one officeDocument relationship.');
  }

  const relationship = officeDocumentRelationships[0];
  const partName = resolveInternalTarget('', relationship.target, relationship.targetMode);
  const contentTypes = parseContentTypesPart(contentTypesXml, options);
  if (!contentTypes.overrides.has(partName)) {
    fail('MISSING_MAIN_DOCUMENT_CONTENT_TYPE_OVERRIDE', 'Main document part must have an explicit content type override.');
  }
  const contentType = contentTypes.overrides.get(partName);

  if (contentType !== DOCX_MAIN_CONTENT_TYPE) {
    fail('UNSUPPORTED_MAIN_DOCUMENT_CONTENT_TYPE', 'Main document part is not a supported non-macro DOCX document.');
  }

  return Object.freeze({ partName, contentType });
}

module.exports = {
  parseContentTypesPart,
  contentTypeForPart,
  resolveMainDocumentPart,
  CONTENT_TYPES_NS,
  OFFICE_DOCUMENT_RELATIONSHIP_TYPES,
  DOCX_MAIN_CONTENT_TYPE,
  MAX_CONTENT_TYPE_ENTRIES
};
