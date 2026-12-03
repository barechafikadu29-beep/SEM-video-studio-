'use strict';

// Experimental, read-only header/footer XML normalizer. It extracts text and
// table structure only; drawings, fields and unsupported embedded content are
// represented as warnings/placeholders. No relationship is dereferenced.
const { parseXmlPart } = require('./docx-parser-runtime/xml-parser-poc.cjs');

const WORD_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main'
]);
const LIMITS = Object.freeze({
  maxBlocks: 10000,
  maxTextPerBlock: 20000,
  maxTotalText: 1000000,
  maxWarnings: 200,
  maxTableDepth: 32
});
const METADATA_ELEMENTS = new Set([
  'pPr', 'rPr', 'tblPr', 'tblGrid', 'trPr', 'tcPr',
  'bookmarkStart', 'bookmarkEnd', 'proofErr', 'sectPr', 'sdtPr', 'sdtEndPr',
  'customXmlPr', 'tblPrChange', 'trPrChange', 'tcPrChange', 'pPrChange', 'rPrChange',
  'commentRangeStart', 'commentRangeEnd', 'commentReference', 'moveToRangeStart',
  'moveToRangeEnd', 'lastRenderedPageBreak'
]);
const IGNORED_CONTENT = new Set(['del', 'delText', 'moveFrom', 'moveFromRangeStart', 'moveFromRangeEnd']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isWord(node, localName) {
  return Boolean(node && node.nodeType === 1 &&
    WORD_NAMESPACES.has(node.namespaceURI) && node.localName === localName);
}

function elementChildren(node) {
  const out = [];
  for (let child = node && node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) out.push(child);
  }
  return out;
}

function cleanText(value) {
  return String(value)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \f\v]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeHeaderFooterXml(xmlBuffer, expectedKind, options = {}) {
  if (!['header', 'footer'].includes(expectedKind)) {
    fail('INVALID_HEADER_FOOTER_KIND', 'Header/footer XML kind must be header or footer.');
  }
  const document = parseXmlPart(xmlBuffer, options);
  const root = document.documentElement;
  const expectedRoot = expectedKind === 'header' ? 'hdr' : 'ftr';
  if (!isWord(root, expectedRoot)) {
    fail('INVALID_HEADER_FOOTER_ROOT', 'Header/footer part root does not match its expected kind.');
  }

  const limits = { ...LIMITS, ...(options.limits || {}) };
  for (const [key, value] of Object.entries(limits)) {
    if (!Object.hasOwn(LIMITS, key) || !Number.isSafeInteger(value) || value < 1) {
      fail('INVALID_HEADER_FOOTER_LIMITS', 'Header/footer extraction limits are invalid.');
    }
  }

  const blocks = [];
  const warnings = [];
  let totalText = 0;
  let fieldWarningAdded = false;

  function warn(message) {
    if (warnings.length < limits.maxWarnings && !warnings.includes(message)) warnings.push(message);
  }

  function addBlock(kind, text, extra = {}) {
    const value = cleanText(text);
    if (blocks.length >= limits.maxBlocks) {
      fail('HEADER_FOOTER_BLOCK_LIMIT', 'Header/footer contains too many structural blocks.');
    }
    if (value.length > limits.maxTextPerBlock) {
      fail('HEADER_FOOTER_BLOCK_TEXT_LIMIT', 'A header/footer block exceeds its text limit.');
    }
    totalText += value.length;
    if (totalText > limits.maxTotalText) {
      fail('HEADER_FOOTER_TOTAL_TEXT_LIMIT', 'Header/footer text exceeds its total limit.');
    }
    blocks.push({
      id: 'hf-' + blocks.length,
      kind,
      text: value,
      order: blocks.length,
      ...extra
    });
  }

  function collectText(node, skipNestedTables = false) {
    if (!node) return '';
    if (node.nodeType === 3 || node.nodeType === 4) return '';
    if (node.nodeType !== 1) return '';
    if (!WORD_NAMESPACES.has(node.namespaceURI)) return '';
    const name = node.localName;
    if (IGNORED_CONTENT.has(name)) return '';
    if (name === 'tbl' && skipNestedTables) return '';
    if (name === 't') return node.textContent || '';
    if (name === 'tab') return '\t';
    if (name === 'br' || name === 'cr') return '\n';
    if (name === 'fldChar' || name === 'instrText') {
      if (!fieldWarningAdded) {
        fieldWarningAdded = true;
        warn('Dynamic field instructions were not evaluated; cached text, if present, is shown for teacher review.');
      }
      return '';
    }
    if (name === 'drawing' || name === 'pict' || name === 'object') return '';
    let text = '';
    for (let child = node.firstChild; child; child = child.nextSibling) {
      text += collectText(child, skipNestedTables);
    }
    return text;
  }

  function hasVisualContent(node) {
    if (!node || node.nodeType !== 1 || !WORD_NAMESPACES.has(node.namespaceURI)) return false;
    if (['drawing', 'pict', 'object'].includes(node.localName)) return true;
    for (const child of elementChildren(node)) {
      if (hasVisualContent(child)) return true;
    }
    return false;
  }

  function addVisualPlaceholder() {
    addBlock('image_placeholder', '', { reason: 'Embedded visual content is not extracted in this pilot.' });
    warn('An embedded visual was omitted; teacher review is required.');
  }

  function emitParagraph(paragraph) {
    const value = collectText(paragraph);
    if (cleanText(value)) addBlock('paragraph', value);
    if (hasVisualContent(paragraph)) addVisualPlaceholder();
  }

  function emitNestedTables(node, depth) {
    if (depth > limits.maxTableDepth) {
      fail('HEADER_FOOTER_TABLE_DEPTH_LIMIT', 'Nested header/footer tables exceed the depth limit.');
    }
    for (const child of elementChildren(node)) {
      if (isWord(child, 'tbl')) emitTable(child, depth + 1);
      else if (!METADATA_ELEMENTS.has(child.localName) && !IGNORED_CONTENT.has(child.localName)) {
        emitNestedTables(child, depth);
      }
    }
  }

  function wordAttribute(element, localName) {
    if (!element || !element.attributes) return null;
    for (let i = 0; i < element.attributes.length; i++) {
      const attribute = element.attributes.item(i);
      if (attribute.localName === localName && WORD_NAMESPACES.has(attribute.namespaceURI)) {
        return attribute.value;
      }
    }
    return null;
  }

  function onOffEnabled(element) {
    const value = wordAttribute(element, 'val');
    return value === null || !['0', 'false', 'off', 'no'].includes(String(value).toLowerCase());
  }

  function isHeaderRow(row) {
    const properties = elementChildren(row).find(child =>
      isWord(child, 'trPr')
    );
    return Boolean(properties && elementChildren(properties).some(child =>
      isWord(child, 'tblHeader') && onOffEnabled(child)
    ));
  }

  function cellSpan(cell) {
    const properties = elementChildren(cell).find(child =>
      isWord(child, 'tcPr')
    );
    if (!properties) return {};
    const gridSpan = elementChildren(properties).find(child =>
      isWord(child, 'gridSpan')
    );
    if (!gridSpan) return {};
    for (let i = 0; i < gridSpan.attributes.length; i++) {
      const attribute = gridSpan.attributes.item(i);
      if (attribute.localName === 'val' && WORD_NAMESPACES.has(attribute.namespaceURI) &&
          /^[1-9][0-9]{0,3}$/.test(attribute.value)) {
        const value = Number(attribute.value);
        if (value >= 1 && value <= 1000 && value !== 1) return { columnSpan: value };
      }
    }
    return {};
  }

  function emitTable(table, depth = 1) {
    if (depth > limits.maxTableDepth) {
      fail('HEADER_FOOTER_TABLE_DEPTH_LIMIT', 'Nested header/footer tables exceed the depth limit.');
    }
    addBlock('table', '', { tableDepth: depth });
    for (const row of elementChildren(table)) {
      if (!isWord(row, 'tr')) continue;
      const headerRow = isHeaderRow(row);
      addBlock('table_row', '', { tableDepth: depth, headerRow });
      for (const cell of elementChildren(row)) {
        if (!isWord(cell, 'tc')) continue;
        const value = collectText(cell, true);
        addBlock('table_cell', value, {
          tableDepth: depth,
          headerCell: headerRow,
          ...cellSpan(cell)
        });
        if (hasVisualContent(cell)) addVisualPlaceholder();
        emitNestedTables(cell, depth);
      }
    }
  }

  function walkContainer(container) {
    for (const child of elementChildren(container)) {
      if (isWord(child, 'p')) emitParagraph(child);
      else if (isWord(child, 'tbl')) emitTable(child, 1);
      else if (isWord(child, 'sdt') || isWord(child, 'sdtContent') ||
               isWord(child, 'customXml') || isWord(child, 'smartTag') ||
               isWord(child, 'hyperlink') || isWord(child, 'ins')) {
        walkContainer(child);
      } else if (isWord(child, 'drawing') || isWord(child, 'pict') || isWord(child, 'object')) {
        addVisualPlaceholder();
      } else if (isWord(child, 'altChunk')) {
        addBlock('unknown', '', { reason: 'Linked or embedded alternative content is not imported.' });
        warn('Alternative embedded content was omitted.');
      } else if (!METADATA_ELEMENTS.has(child.localName) && !IGNORED_CONTENT.has(child.localName)) {
        const value = cleanText(collectText(child));
        if (value) addBlock('unknown', value, { sourceTag: String(child.localName).slice(0, 40) });
        warn('An unsupported header/footer element was reduced to plain text (' +
          String(child.localName).slice(0, 40) + ').');
      }
    }
  }

  walkContainer(root);
  return Object.freeze({
    partKind: expectedKind,
    blocks: Object.freeze(blocks.map(block => Object.freeze(block))),
    warnings: Object.freeze(warnings)
  });
}

module.exports = { normalizeHeaderFooterXml, LIMITS, WORD_NAMESPACES };
