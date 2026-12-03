'use strict';

// Experimental XML-to-section descriptor extractor. It is not connected to
// the production DOCX worker or browser upload flow.
const { parseXmlPart } = require('./xml-parser-poc.cjs');

const WORD_NS = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main'
]);
const REL_NS = new Set([
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/',
  'http://purl.oclc.org/ooxml/officeDocument/relationships/'
]);
const MAX_SECTIONS = 200;
const MAX_REFERENCES_PER_SECTION = 6;
const VARIANTS = new Set(['default', 'first', 'even']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isWordElement(node, localName) {
  return node && node.nodeType === 1 &&
    WORD_NS.has(node.namespaceURI) && node.localName === localName;
}

function attributeValueInNamespaces(element, namespaces, localName) {
  for (let i = 0; i < element.attributes.length; i++) {
    const attribute = element.attributes.item(i);
    if (attribute.localName === localName && namespaces.has(attribute.namespaceURI)) {
      return attribute.value;
    }
  }
  return null;
}

function elementChildren(node) {
  const result = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) result.push(child);
  }
  return result;
}

function extractSectionDescriptors(xmlBuffer, options = {}) {
  const document = parseXmlPart(xmlBuffer, options);
  const root = document.documentElement;
  if (!isWordElement(root, 'document')) {
    fail('INVALID_WORD_DOCUMENT_ROOT', 'The XML root is not a WordprocessingML document.');
  }

  const bodies = elementChildren(root).filter(node => isWordElement(node, 'body'));
  if (bodies.length !== 1) {
    fail('INVALID_WORD_DOCUMENT_BODY', 'The WordprocessingML document must contain exactly one body.');
  }
  const body = bodies[0];
  const bodyChildren = elementChildren(body);
  const finalSectionNodes = bodyChildren.filter(node => isWordElement(node, 'sectPr'));
  if (finalSectionNodes.length > 1 ||
      (finalSectionNodes.length === 1 && bodyChildren[bodyChildren.length - 1] !== finalSectionNodes[0])) {
    fail('INVALID_FINAL_SECTION_PROPERTIES', 'Final section properties must occur once as the last body child.');
  }

  const sectionNodes = [];
  const stack = [body];
  while (stack.length) {
    const node = stack.pop();
    if (isWordElement(node, 'sectPr')) {
      const parent = node.parentNode;
      const validFinal = parent === body;
      const validParagraph = isWordElement(parent, 'pPr') &&
        isWordElement(parent.parentNode, 'p');
      if (!validFinal && !validParagraph) {
        fail('INVALID_SECTION_PROPERTIES_LOCATION', 'Section properties are outside an allowed body or paragraph location.');
      }
      sectionNodes.push(node);
      continue;
    }
    const children = elementChildren(node);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }

  if (sectionNodes.length > MAX_SECTIONS) {
    fail('XML_SECTION_LIMIT', 'Document section count exceeds its configured limit.');
  }

  const sections = [];
  const warnings = [];
  for (let sectionIndex = 0; sectionIndex < sectionNodes.length; sectionIndex++) {
    const sectionNode = sectionNodes[sectionIndex];
    const references = [];
    const seen = new Set();

    for (const child of elementChildren(sectionNode)) {
      if (!WORD_NS.has(child.namespaceURI) ||
          !['headerReference', 'footerReference'].includes(child.localName)) continue;

      const kind = child.localName === 'headerReference' ? 'header' : 'footer';
      const variant = child.getAttributeNS(child.namespaceURI, 'type');
      const relationshipId = attributeValueInNamespaces(child, REL_NS, 'id');

      if (!VARIANTS.has(variant)) {
        warnings.push({ code: 'INVALID_OR_MISSING_SECTION_VARIANT', sectionIndex, kind });
        continue;
      }
      if (!relationshipId || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(relationshipId)) {
        warnings.push({ code: 'INVALID_OR_MISSING_SECTION_RELATIONSHIP_ID', sectionIndex, kind, variant });
        continue;
      }
      const key = kind + ':' + variant;
      if (seen.has(key)) {
        fail('DUPLICATE_SECTION_REFERENCE_VARIANT', 'A section contains duplicate header/footer variants.');
      }
      seen.add(key);
      references.push(Object.freeze({ kind, variant, relationshipId }));
    }

    if (references.length > MAX_REFERENCES_PER_SECTION) {
      fail('XML_SECTION_REFERENCE_LIMIT', 'Section header/footer reference count exceeds its limit.');
    }
    sections.push(Object.freeze({ sectionIndex, references: Object.freeze(references) }));
  }

  return Object.freeze({
    sections: Object.freeze(sections),
    warnings: Object.freeze(warnings),
    sectionCount: sections.length
  });
}

module.exports = { extractSectionDescriptors, WORD_NS, REL_NS };
