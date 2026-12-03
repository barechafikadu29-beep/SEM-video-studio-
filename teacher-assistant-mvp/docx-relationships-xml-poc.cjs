'use strict';

// Experimental OPC relationships XML reader. It returns a strict in-memory
// relationship index and never dereferences any target.
const { parseXmlPart } = require('./docx-parser-runtime/xml-parser-poc.cjs');
const { indexRelationships } = require('./docx-opc-relationships.cjs');

const PACKAGE_RELATIONSHIP_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/package/2006/relationships',
  'http://purl.oclc.org/ooxml/package/relationships'
]);
const MAX_RELATIONSHIPS = 2000;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function parseRelationshipsXml(xmlBuffer, options = {}) {
  const document = parseXmlPart(xmlBuffer, options);
  const root = document.documentElement;

  if (!root || root.localName !== 'Relationships' ||
      !PACKAGE_RELATIONSHIP_NAMESPACES.has(root.namespaceURI)) {
    fail('INVALID_RELATIONSHIPS_ROOT', 'OPC relationships XML has an unsupported root or namespace.');
  }

  const relationships = [];
  for (let child = root.firstChild; child; child = child.nextSibling) {
    if (child.nodeType !== 1) continue;
    if (child.localName !== 'Relationship' || child.namespaceURI !== root.namespaceURI) {
      fail('INVALID_RELATIONSHIP_ELEMENT', 'OPC relationships may contain only Relationship elements.');
    }
    if (child.firstChild && child.firstChild.nodeType === 1) {
      fail('INVALID_RELATIONSHIP_ELEMENT', 'Relationship elements must not contain nested elements.');
    }
    if (relationships.length >= MAX_RELATIONSHIPS) {
      fail('RELATIONSHIP_LIMIT', 'OPC relationship set exceeds its supported limit.');
    }

    const id = child.getAttribute('Id') || '';
    const type = child.getAttribute('Type') || '';
    const target = child.getAttribute('Target') || '';
    const targetMode = child.hasAttribute('TargetMode')
      ? child.getAttribute('TargetMode')
      : undefined;

    if (id.length > 128 || type.length > 512 || target.length > 2048 ||
        (targetMode !== undefined && targetMode.length > 16)) {
      fail('RELATIONSHIP_ATTRIBUTE_LIMIT', 'OPC relationship attribute exceeds its length limit.');
    }
    if (targetMode !== undefined && targetMode !== '' &&
        targetMode !== 'Internal' && targetMode !== 'External') {
      fail('INVALID_RELATIONSHIP_TARGET_MODE', 'OPC relationship TargetMode is invalid.');
    }

    relationships.push({ id, type, target, ...(targetMode === undefined ? {} : { targetMode }) });
  }

  return indexRelationships(relationships);
}

module.exports = {
  parseRelationshipsXml,
  PACKAGE_RELATIONSHIP_NAMESPACES,
  MAX_RELATIONSHIPS
};
