'use strict';

// Experimental OOXML section-reference extractor. It uses the isolated XML
// parser candidate but is not connected to the production DOCX worker.
const { parseXmlPart } = require('./docx-parser-runtime/xml-parser-poc.cjs');

const WORD_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main'
]);
const RELATIONSHIP_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  'http://purl.oclc.org/ooxml/officeDocument/relationships'
]);
const MAX_SECTIONS = 200;
const MAX_REFERENCES_PER_SECTION = 6;
const VARIANTS = new Set(['default', 'first', 'even']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function elementChildren(node) {
  const result = [];
  for (let child = node && node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) result.push(child);
  }
  return result;
}

function isWordElement(node, localName) {
  return Boolean(node && node.nodeType === 1 &&
    WORD_NAMESPACES.has(node.namespaceURI) && node.localName === localName);
}

function attributeValue(element, namespaces, localName) {
  if (!element || !element.attributes) return null;
  for (let i = 0; i < element.attributes.length; i++) {
    const attribute = element.attributes.item(i);
    if (attribute.localName === localName && namespaces.has(attribute.namespaceURI)) {
      return attribute.value;
    }
  }
  return null;
}

function readSectionReferences(sectPr, sectionIndex, warnings) {
  const references = [];
  const seen = new Set();

  for (const child of elementChildren(sectPr)) {
    if (!isWordElement(child, 'headerReference') &&
        !isWordElement(child, 'footerReference')) continue;

    const kind = child.localName === 'headerReference' ? 'header' : 'footer';
    const variant = attributeValue(child, WORD_NAMESPACES, 'type') || 'default';
    const relationshipId = attributeValue(child, RELATIONSHIP_NAMESPACES, 'id');

    if (!VARIANTS.has(variant)) {
      warnings.push({
        code: 'INVALID_SECTION_REFERENCE_VARIANT',
        sectionIndex,
        kind,
        variant: String(variant).slice(0, 80)
      });
      continue;
    }
    if (!relationshipId || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(relationshipId)) {
      warnings.push({
        code: 'MISSING_SECTION_RELATIONSHIP_ID',
        sectionIndex,
        kind,
        variant
      });
      continue;
    }

    const key = kind + ':' + variant;
    if (seen.has(key)) {
      fail('DUPLICATE_SECTION_REFERENCE', 'A section cannot contain duplicate header/footer variants.');
    }
    seen.add(key);
    references.push(Object.freeze({ kind, variant, relationshipId }));

    if (references.length > MAX_REFERENCES_PER_SECTION) {
      fail('SECTION_REFERENCE_LIMIT', 'Section contains more than six header/footer references.');
    }
  }

  return Object.freeze(references);
}

function extractDocxSections(xmlBuffer, options = {}) {
  const document = parseXmlPart(xmlBuffer, options);
  const root = document.documentElement;

  if (!isWordElement(root, 'document')) {
    fail('INVALID_DOCUMENT_ROOT', 'Main document XML must have a WordprocessingML document root.');
  }

  const bodyNodes = elementChildren(root).filter(node => isWordElement(node, 'body'));
  if (bodyNodes.length !== 1) {
    fail('INVALID_DOCUMENT_BODY', 'Main document XML must contain exactly one direct body element.');
  }
  const body = bodyNodes[0];
  const bodyChildren = elementChildren(body);
  const bodySectionNodes = bodyChildren.filter(node => isWordElement(node, 'sectPr'));

  if (bodySectionNodes.length > 1) {
    fail('DUPLICATE_BODY_SECTION_PROPERTIES', 'Document body contains multiple final section property elements.');
  }
  if (bodySectionNodes.length === 1 && bodyChildren[bodyChildren.length - 1] !== bodySectionNodes[0]) {
    fail('BODY_SECTION_PROPERTIES_NOT_LAST', 'Final body-level section properties must be the last element child.');
  }

  const sections = [];
  const warnings = [];

  for (const paragraph of bodyChildren) {
    if (!isWordElement(paragraph, 'p')) continue;
    const paragraphProperties = elementChildren(paragraph).filter(node => isWordElement(node, 'pPr'));
    if (paragraphProperties.length > 1) {
      fail('DUPLICATE_PARAGRAPH_PROPERTIES', 'Paragraph contains multiple direct paragraph-property elements.');
    }
    if (!paragraphProperties.length) continue;

    const sectionNodes = elementChildren(paragraphProperties[0]).filter(node => isWordElement(node, 'sectPr'));
    if (sectionNodes.length > 1) {
      fail('DUPLICATE_PARAGRAPH_SECTION_PROPERTIES', 'Paragraph contains multiple section property elements.');
    }
    if (!sectionNodes.length) continue;

    const pPrChildren = elementChildren(paragraphProperties[0]);
    const sectionPosition = pPrChildren.indexOf(sectionNodes[0]);
    const trailingWordProperties = pPrChildren.slice(sectionPosition + 1)
      .filter(node => WORD_NAMESPACES.has(node.namespaceURI));
    if (trailingWordProperties.length) {
      warnings.push({
        code: 'NONCANONICAL_PARAGRAPH_PROPERTY_ORDER',
        sectionIndex: sections.length,
        trailingWordPropertyNames: trailingWordProperties
          .slice(0, 8)
          .map(node => String(node.localName || 'unknown').slice(0, 40))
      });
    }
    const trailingForeignProperties = pPrChildren.slice(sectionPosition + 1)
      .filter(node => !WORD_NAMESPACES.has(node.namespaceURI));
    if (trailingForeignProperties.length) {
      warnings.push({
        code: 'IGNORED_FOREIGN_PARAGRAPH_PROPERTY_EXTENSION',
        sectionIndex: sections.length
      });
    }
    if (sections.length >= MAX_SECTIONS - 1) {
      fail('SECTION_LIMIT', 'Document exceeds the supported section limit.');
    }
    const sectionIndex = sections.length;
    sections.push(Object.freeze({
      sectionIndex,
      references: readSectionReferences(sectionNodes[0], sectionIndex, warnings)
    }));
  }

  if (sections.length >= MAX_SECTIONS) {
    fail('SECTION_LIMIT', 'Document exceeds the supported section limit.');
  }
  const finalIndex = sections.length;
  sections.push(Object.freeze({
    sectionIndex: finalIndex,
    references: bodySectionNodes.length
      ? readSectionReferences(bodySectionNodes[0], finalIndex, warnings)
      : Object.freeze([])
  }));

  return Object.freeze({
    sections: Object.freeze(sections),
    warnings: Object.freeze(warnings)
  });
}

module.exports = {
  extractDocxSections,
  readSectionReferences,
  WORD_NAMESPACES,
  RELATIONSHIP_NAMESPACES,
  MAX_SECTIONS
};
