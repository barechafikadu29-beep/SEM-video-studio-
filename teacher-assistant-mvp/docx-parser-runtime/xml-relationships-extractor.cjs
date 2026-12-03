'use strict';

// Experimental parser for the main document relationship part. It accepts
// bytes only and never resolves or fetches any relationship target.
const { parseXmlPart } = require('./xml-parser-poc.cjs');
const { indexRelationships } = require('../../docx-opc-relationships.cjs');

const OPC_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MAX_RELATIONSHIPS = 2000;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function parseRelationshipsPart(xmlBuffer, options = {}) {
  const document = parseXmlPart(xmlBuffer, options);
  const root = document.documentElement;
  if (!root || root.nodeType !== 1 ||
      root.localName !== 'Relationships' ||
      root.namespaceURI !== OPC_REL_NS) {
    fail('INVALID_RELATIONSHIPS_ROOT', 'The XML root is not an OPC Relationships part.');
  }

  const relationships = [];
  for (let child = root.firstChild; child; child = child.nextSibling) {
    if (child.nodeType !== 1) continue;
    if (child.localName !== 'Relationship' || child.namespaceURI !== OPC_REL_NS) {
      fail('UNSUPPORTED_RELATIONSHIP_ELEMENT', 'The relationship part contains an unsupported child element.');
    }
    if (relationships.length >= MAX_RELATIONSHIPS) {
      fail('RELATIONSHIP_COUNT_LIMIT', 'Relationship count exceeds its configured limit.');
    }

    const id = child.getAttribute('Id');
    const type = child.getAttribute('Type');
    const target = child.getAttribute('Target');
    const targetMode = child.hasAttribute('TargetMode')
      ? child.getAttribute('TargetMode')
      : undefined;

    relationships.push({ id, type, target, targetMode });
  }

  return indexRelationships(relationships);
}

module.exports = { parseRelationshipsPart, OPC_REL_NS, MAX_RELATIONSHIPS };
