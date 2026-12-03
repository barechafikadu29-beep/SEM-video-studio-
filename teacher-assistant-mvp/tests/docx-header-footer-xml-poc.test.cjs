'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeHeaderFooterXml } = require('../docx-header-footer-xml-poc.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
function xml(root, body) {
  return Buffer.from(`<w:${root} xmlns:w="${W}" xmlns:r="${R}">${body}</w:${root}>`, 'utf8');
}

test('extracts multilingual header/footer paragraphs and line breaks', () => {
  const input = xml('hdr',
    '<w:p><w:r><w:t>TechZone Academy</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>Afaan Oromoo አማርኛ</w:t><w:br/><w:t>English</w:t></w:r></w:p>'
  );
  const result = normalizeHeaderFooterXml(input, 'header');
  assert.equal(result.partKind, 'header');
  assert.deepEqual(result.blocks.map(block => block.text), [
    'TechZone Academy',
    'Afaan Oromoo አማርኛ\nEnglish'
  ]);
});

test('extracts table rows, cells and nested tables without flattening nested text', () => {
  const input = xml('ftr',
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Outer cell</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Inner cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '</w:tc><w:tc><w:p><w:r><w:t>Second cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
  );
  const result = normalizeHeaderFooterXml(input, 'footer');
  assert.deepEqual(result.blocks.map(block => [block.kind, block.text, block.tableDepth]), [
    ['table', '', 1],
    ['table_row', '', 1],
    ['table_cell', 'Outer cell', 1],
    ['table', '', 2],
    ['table_row', '', 2],
    ['table_cell', 'Inner cell', 2],
    ['table_cell', 'Second cell', 1]
  ]);
});

test('preserves cached field text but never evaluates field instructions', () => {
  const input = xml('hdr',
    '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
    '<w:r><w:instrText> PAGE </w:instrText></w:r>' +
    '<w:r><w:t>3</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
  );
  const result = normalizeHeaderFooterXml(input, 'header');
  assert.equal(result.blocks[0].text, '3');
  assert.ok(result.warnings.some(warning => warning.includes('Dynamic field instructions')));
});

test('replaces embedded drawings and altChunk content with inert placeholders', () => {
  const input = xml('hdr',
    '<w:p><w:r><w:drawing><w:docPr descr="Logo"/></w:drawing></w:r></w:p>' +
    '<w:altChunk r:id="rExternal"/>'
  );
  const result = normalizeHeaderFooterXml(input, 'header');
  assert.ok(result.blocks.some(block => block.kind === 'image_placeholder'));
  assert.ok(result.blocks.some(block => block.kind === 'unknown'));
  assert.ok(result.warnings.some(warning => warning.includes('visual')));
  assert.ok(result.warnings.some(warning => warning.includes('Alternative embedded')));
});

test('rejects mismatched roots, malformed XML and invalid kind', () => {
  assert.throws(() => normalizeHeaderFooterXml(xml('hdr', ''), 'footer'), {
    code: 'INVALID_HEADER_FOOTER_ROOT'
  });
  assert.throws(() => normalizeHeaderFooterXml(Buffer.from('<w:hdr>'), 'header'), {
    code: 'XML_NOT_WELL_FORMED'
  });
  assert.throws(() => normalizeHeaderFooterXml(xml('hdr', ''), 'body'), {
    code: 'INVALID_HEADER_FOOTER_KIND'
  });
});

test('enforces block, text and nested-table limits', () => {
  assert.throws(() => normalizeHeaderFooterXml(xml('hdr',
    '<w:p><w:r><w:t>Too long</w:t></w:r></w:p>'
  ), 'header', { limits: { maxTextPerBlock: 3 } }), {
    code: 'HEADER_FOOTER_BLOCK_TEXT_LIMIT'
  });

  const nested = '<w:tbl><w:tr><w:tc>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>deep</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '</w:tc></w:tr></w:tbl>';
  assert.throws(() => normalizeHeaderFooterXml(xml('hdr', nested), 'header', {
    limits: { maxTableDepth: 1 }
  }), { code: 'HEADER_FOOTER_TABLE_DEPTH_LIMIT' });
});


test('ignores XML indentation between runs instead of inventing line breaks', () => {
  const input = xml('hdr',
    '\n  <w:p>\n    <w:r><w:t>Afaan</w:t></w:r>\n    <w:r><w:t>Oromoo</w:t></w:r>\n  </w:p>\n'
  );
  const result = normalizeHeaderFooterXml(input, 'header');
  assert.equal(result.blocks[0].text, 'AfaanOromoo');
});


test('preserves repeated table header rows and merged-column spans', () => {
  const input = xml('hdr',
    '<w:tbl><w:tr><w:trPr><w:tblHeader/></w:trPr>' +
    '<w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Heading</w:t></w:r></w:p></w:tc>' +
    '</w:tr><w:tr><w:tc><w:p><w:r><w:t>Value</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
  );
  const result = normalizeHeaderFooterXml(input, 'header');
  const rows = result.blocks.filter(block => block.kind === 'table_row');
  const cells = result.blocks.filter(block => block.kind === 'table_cell');
  assert.equal(rows[0].headerRow, true);
  assert.equal(rows[1].headerRow, false);
  assert.equal(cells[0].headerCell, true);
  assert.equal(cells[0].columnSpan, 2);
  assert.equal(cells[1].headerCell, false);
});


test('respects an explicit false value on a repeated table header marker', () => {
  const input = xml('hdr',
    '<w:tbl><w:tr><w:trPr><w:tblHeader w:val="false"/></w:trPr>' +
    '<w:tc><w:p><w:r><w:t>Ordinary row</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
  );
  const result = normalizeHeaderFooterXml(input, 'header');
  assert.equal(result.blocks.find(block => block.kind === 'table_row').headerRow, false);
  assert.equal(result.blocks.find(block => block.kind === 'table_cell').headerCell, false);
});

test('accepts strict WordprocessingML namespace for header/footer parts', () => {
  const strict = 'http://purl.oclc.org/ooxml/wordprocessingml/main';
  const input = Buffer.from(
    '<w:hdr xmlns:w="' + strict + '"><w:p><w:r><w:t>Strict namespace</w:t></w:r></w:p></w:hdr>'
  );
  const result = normalizeHeaderFooterXml(input, 'header');
  assert.equal(result.blocks[0].text, 'Strict namespace');
});
