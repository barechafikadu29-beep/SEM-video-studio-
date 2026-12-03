'use strict';

// Experimental, read-only inspection of a header/footer XML part.
// It never follows image, hyperlink, or other relationships.
const { parseXmlPart } = require('./xml-parser-poc.cjs');

const WORD_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main'
]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function inspectHeaderFooterPart(xmlBuffer, expectedKind, options = {}) {
  if (!['header', 'footer'].includes(expectedKind)) {
    fail('INVALID_HEADER_FOOTER_KIND', 'Expected part kind must be header or footer.');
  }
  const document = parseXmlPart(xmlBuffer, options);
  const root = document.documentElement;
  const expectedRoot = expectedKind === 'header' ? 'hdr' : 'ftr';
  if (!root || root.nodeType !== 1 || root.localName !== expectedRoot ||
      !WORD_NAMESPACES.has(root.namespaceURI)) {
    fail('INVALID_HEADER_FOOTER_ROOT', 'Header/footer part has an unexpected WordprocessingML root.');
  }

  let paragraphCount = 0;
  let tableCount = 0;
  let rowCount = 0;
  let cellCount = 0;
  const textRuns = [];
  const stack = [root];

  while (stack.length) {
    const node = stack.pop();
    if (node.nodeType === 1) {
      if (WORD_NAMESPACES.has(node.namespaceURI)) {
        if (node.localName === 'p') paragraphCount += 1;
        else if (node.localName === 'tbl') tableCount += 1;
        else if (node.localName === 'tr') rowCount += 1;
        else if (node.localName === 'tc') cellCount += 1;
        else if (node.localName === 't') textRuns.push(node.textContent || '');
      }
      const children = [];
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 1) children.push(child);
      }
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
  }

  return Object.freeze({
    kind: expectedKind,
    paragraphCount,
    tableCount,
    rowCount,
    cellCount,
    text: textRuns.join('')
  });
}

module.exports = { inspectHeaderFooterPart, WORD_NAMESPACES };
