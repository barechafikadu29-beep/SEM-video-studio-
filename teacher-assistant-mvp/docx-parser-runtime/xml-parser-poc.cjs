'use strict';

// Experimental XML parser adapter. This is deliberately not imported by the
// production DOCX worker and is not an approved upload parser.
const { TextDecoder } = require('node:util');
const { DOMParser } = require('@xmldom/xmldom');

const DEFAULT_MAX_XML_BYTES = 2 * 1024 * 1024;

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
  return document;
}

module.exports = { parseXmlPart, DEFAULT_MAX_XML_BYTES };
