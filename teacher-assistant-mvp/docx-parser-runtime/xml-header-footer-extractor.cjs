'use strict';

// Experimental, read-only extraction of bounded header/footer blocks.
// It never follows image, hyperlink, field, or other relationships.
const { parseXmlPart } = require('./xml-parser-poc.cjs');

const WORD_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main'
]);
const MAX_BLOCKS = 10000;
const MAX_TEXT_PER_BLOCK = 20000;
const MAX_TOTAL_TEXT = 1000000;
const MAX_WARNINGS = 200;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isWord(node, localName) {
  return node && node.nodeType === 1 &&
    WORD_NAMESPACES.has(node.namespaceURI) && node.localName === localName;
}

function children(node) {
  const result = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) result.push(child);
  }
  return result;
}

function cleanText(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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

  const blocks = [];
  const warnings = [];
  let totalText = 0;
  let paragraphCount = 0;
  let tableCount = 0;
  let rowCount = 0;
  let cellCount = 0;

  function warn(message) {
    if (warnings.length < MAX_WARNINGS && !warnings.includes(message)) warnings.push(message);
  }

  function addBlock(kind, rawText, extra = {}) {
    const text = cleanText(rawText);
    if (blocks.length >= MAX_BLOCKS) fail('HEADER_FOOTER_BLOCK_LIMIT', 'Header/footer contains too many blocks.');
    if (text.length > MAX_TEXT_PER_BLOCK) fail('HEADER_FOOTER_BLOCK_TEXT_LIMIT', 'A header/footer block exceeds its text limit.');
    totalText += text.length;
    if (totalText > MAX_TOTAL_TEXT) fail('HEADER_FOOTER_TOTAL_TEXT_LIMIT', 'Header/footer text exceeds its total limit.');
    blocks.push(Object.freeze({
      id: 'hf-' + blocks.length,
      kind,
      text,
      order: blocks.length,
      partName: typeof options.partName === 'string' ? options.partName : '',
      headerFooterKind: expectedKind,
      ...extra
    }));
  }

  function inlineText(node, depth = 0) {
    if (!node || depth > 80) {
      if (depth > 80) warn('Deep inline content was truncated.');
      return '';
    }
    if (node.nodeType === 3 || node.nodeType === 4) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    if (isWord(node, 't')) return node.textContent || '';
    if (isWord(node, 'tab')) return '\t';
    if (isWord(node, 'br') || isWord(node, 'cr')) return '\n';
    if (isWord(node, 'instrText')) {
      warn('Field instructions in header/footer content were not interpreted.');
      return '';
    }
    if (isWord(node, 'drawing') || isWord(node, 'pict') ||
        isWord(node, 'object') || isWord(node, 'oleObject')) return '';
    return Array.from(node.childNodes || []).map(child => inlineText(child, depth + 1)).join('');
  }

  function emitUnsupported(node, depth = 0) {
    if (!node || depth > 80 || node.nodeType !== 1) return;
    if (isWord(node, 'drawing') || isWord(node, 'pict') ||
        isWord(node, 'object') || isWord(node, 'oleObject')) {
      addBlock('image_placeholder', '', { reason: 'Embedded visual/object content is not extracted.' });
      warn('An embedded visual or object in a header/footer was omitted.');
      return;
    }
    if (isWord(node, 'fldSimple') || isWord(node, 'instrText')) {
      warn('Dynamic field content in a header/footer requires teacher review.');
      return;
    }
    for (const child of children(node)) emitUnsupported(child, depth + 1);
  }

  function countParagraphsOutsideNestedTables(node, depth = 0) {
    if (!node || depth > 80 || node.nodeType !== 1) return 0;
    if (isWord(node, 'tbl') && depth > 0) return 0;
    let count = isWord(node, 'p') ? 1 : 0;
    for (const child of children(node)) count += countParagraphsOutsideNestedTables(child, depth + 1);
    return count;
  }

  function textOutsideNestedTables(node, depth = 0) {
    if (!node || depth > 80) return '';
    if (isWord(node, 'tbl') && depth > 0) return '';
    if (node.nodeType === 3 || node.nodeType === 4) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    if (isWord(node, 't')) return node.textContent || '';
    if (isWord(node, 'tab')) return '\t';
    if (isWord(node, 'br') || isWord(node, 'cr')) return '\n';
    if (isWord(node, 'drawing') || isWord(node, 'pict') ||
        isWord(node, 'object') || isWord(node, 'oleObject')) return '';
    return Array.from(node.childNodes || []).map(child => textOutsideNestedTables(child, depth + 1)).join('');
  }

  function walkBlocks(parent, context = {}, depth = 0) {
    if (depth > 80) {
      warn('Deeply nested header/footer structure was truncated.');
      return;
    }
    for (const child of children(parent)) {
      if (isWord(child, 'p')) {
        paragraphCount += 1;
        const value = inlineText(child);
        if (cleanText(value)) addBlock('paragraph', value, context);
        emitUnsupported(child);
      } else if (isWord(child, 'tbl')) {
        walkTable(child, { ...context, tableDepth: (context.tableDepth || 0) + 1 }, depth + 1);
      } else if (isWord(child, 'sdt')) {
        const content = children(child).find(node => isWord(node, 'sdtContent'));
        if (content) walkBlocks(content, context, depth + 1);
        else warn('An empty structured document tag was omitted.');
      } else if (isWord(child, 'drawing') || isWord(child, 'pict') ||
          isWord(child, 'object') || isWord(child, 'oleObject')) {
        addBlock('image_placeholder', '', { ...context, reason: 'Embedded visual/object content is not extracted.' });
        warn('An embedded visual or object in a header/footer was omitted.');
      } else {
        warn('Unsupported header/footer structure was omitted (' + String(child.localName).slice(0, 40) + ').');
      }
    }
  }

  function walkTable(table, context, depth) {
    tableCount += 1;
    addBlock('table', '', context);
    for (const row of children(table)) {
      if (!isWord(row, 'tr')) continue;
      rowCount += 1;
      addBlock('table_row', '', context);
      for (const cell of children(row)) {
        if (!isWord(cell, 'tc')) continue;
        cellCount += 1;
        paragraphCount += countParagraphsOutsideNestedTables(cell);
        addBlock('table_cell', textOutsideNestedTables(cell), {
          ...context,
          headerCell: false
        });
        emitUnsupported(cell);
        walkNestedTables(cell, context, depth + 1);
      }
    }
  }

  function walkNestedTables(node, context, depth) {
    if (depth > 80) {
      warn('Nested table depth was truncated.');
      return;
    }
    for (const child of children(node)) {
      if (isWord(child, 'tbl')) {
        walkTable(child, { ...context, tableDepth: (context.tableDepth || 1) + 1 }, depth + 1);
      } else {
        walkNestedTables(child, context, depth + 1);
      }
    }
  }

  walkBlocks(root);
  const text = blocks.map(block => block.text).filter(Boolean).join('');
  return Object.freeze({
    kind: expectedKind,
    paragraphCount,
    tableCount,
    rowCount,
    cellCount,
    text,
    blocks: Object.freeze(blocks),
    warnings: Object.freeze(warnings)
  });
}

module.exports = { inspectHeaderFooterPart, WORD_NAMESPACES, LIMITS: Object.freeze({
  maxBlocks: MAX_BLOCKS,
  maxTextPerBlock: MAX_TEXT_PER_BLOCK,
  maxTotalText: MAX_TOTAL_TEXT,
  maxWarnings: MAX_WARNINGS
}) };
