'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectHeaderFooterPart } = require('../xml-header-footer-extractor.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

test('inspects header text and simple table structure without following relationships', () => {
  const xml = Buffer.from(
    '<w:hdr xmlns:w="' + W + '">' +
      '<w:p><w:r><w:t>Afaan Oromoo</w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Amharic አማርኛ</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '</w:hdr>',
    'utf8'
  );
  const result = inspectHeaderFooterPart(xml, 'header');
  assert.equal(result.kind, 'header');
  assert.equal(result.paragraphCount, 2);
  assert.equal(result.tableCount, 1);
  assert.equal(result.rowCount, 1);
  assert.equal(result.cellCount, 1);
  assert.equal(result.text, 'Afaan OromooAmharic አማርኛ');
});

test('inspects footer root and preserves multilingual text', () => {
  const xml = Buffer.from(
    '<w:ftr xmlns:w="' + W + '"><w:p><w:r><w:t>Oromoo ኦሮሞ</w:t></w:r></w:p></w:ftr>',
    'utf8'
  );
  const result = inspectHeaderFooterPart(xml, 'footer');
  assert.equal(result.kind, 'footer');
  assert.equal(result.paragraphCount, 1);
  assert.equal(result.text, 'Oromoo ኦሮሞ');
});

test('rejects mismatched roots and invalid part kinds', () => {
  const header = Buffer.from('<w:hdr xmlns:w="' + W + '"/>');
  assert.throws(() => inspectHeaderFooterPart(header, 'footer'), {
    code: 'INVALID_HEADER_FOOTER_ROOT'
  });
  assert.throws(() => inspectHeaderFooterPart(header, 'document'), {
    code: 'INVALID_HEADER_FOOTER_KIND'
  });
});

test('rejects malformed XML and DTD-bearing header/footer parts', () => {
  assert.throws(
    () => inspectHeaderFooterPart(Buffer.from('<w:hdr>'), 'header'),
    { code: 'XML_NOT_WELL_FORMED' }
  );
  assert.throws(
    () => inspectHeaderFooterPart(Buffer.from('<!DOCTYPE hdr><w:hdr xmlns:w="' + W + '"/>'), 'header'),
    { code: 'XML_DOCTYPE_FORBIDDEN' }
  );
});
