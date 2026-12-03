'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractSectionMapFromXml } = require('../docx-section-pipeline-poc.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P = 'http://schemas.openxmlformats.org/package/2006/relationships';

function documentXml(body) {
  return Buffer.from(`<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${body}</w:body></w:document>`);
}
function relationshipsXml(children) {
  return Buffer.from(`<Relationships xmlns="${P}">${children}</Relationships>`);
}
function rel(id, type, target, mode = '') {
  return '<Relationship Id="' + id + '" Type="' + type + '" Target="' + target + '"' +
    (mode ? ' TargetMode="' + mode + '"' : '') + '/>';
}
const base = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

test('connects section references to canonical header/footer package part names', () => {
  const document = documentXml(
    '<w:sectPr><w:headerReference r:id="rH"/><w:footerReference w:type="first" r:id="rF"/></w:sectPr>'
  );
  const rels = relationshipsXml(
    rel('rH', base + 'header', 'header1.xml') +
    rel('rF', base + 'footer', 'footer2.xml') +
    rel('rLink', base + 'hyperlink', 'https://example.invalid', 'External')
  );
  const result = extractSectionMapFromXml(document, rels);
  assert.deepEqual(result.sections[0].references, [
    { kind: 'header', variant: 'default', relationshipId: 'rH', partName: 'word/header1.xml' },
    { kind: 'footer', variant: 'first', relationshipId: 'rF', partName: 'word/footer2.xml' }
  ]);
  assert.deepEqual(result.parts.map(part => part.partName), [
    'word/header1.xml',
    'word/footer2.xml'
  ]);
  assert.equal(result.warnings.length, 0);
});

test('deduplicates a shared header part but preserves each section reference', () => {
  const document = documentXml(
    '<w:p><w:pPr><w:sectPr><w:headerReference r:id="rH"/></w:sectPr></w:pPr></w:p>' +
    '<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>'
  );
  const rels = relationshipsXml(rel('rH', base + 'header', 'header1.xml'));
  const result = extractSectionMapFromXml(document, rels);
  assert.equal(result.sections.length, 2);
  assert.equal(result.sections[0].references.length, 1);
  assert.equal(result.sections[1].references.length, 1);
  assert.equal(result.parts.length, 1);
});

test('preserves missing and wrong-type relationship warnings', () => {
  const document = documentXml(
    '<w:sectPr><w:headerReference r:id="missing"/><w:footerReference r:id="rH"/></w:sectPr>'
  );
  const rels = relationshipsXml(rel('rH', base + 'header', 'header1.xml'));
  const result = extractSectionMapFromXml(document, rels);
  assert.deepEqual(result.warnings.map(warning => warning.code), [
    'MISSING_SECTION_RELATIONSHIP',
    'SECTION_RELATIONSHIP_TYPE_MISMATCH'
  ]);
  assert.equal(result.sections[0].references.length, 0);
});

test('rejects external and unsafe header/footer targets without fetching them', () => {
  const document = documentXml('<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>');
  assert.throws(() => extractSectionMapFromXml(
    document,
    relationshipsXml(rel('rH', base + 'header', 'https://example.invalid/header.xml', 'External'))
  ), { code: 'EXTERNAL_RELATIONSHIP' });
  assert.throws(() => extractSectionMapFromXml(
    document,
    relationshipsXml(rel('rH', base + 'header', '../../outside.xml'))
  ), { code: 'UNSAFE_RELATIONSHIP_TARGET' });
});

test('fails closed on duplicate relationship IDs before section mapping', () => {
  const document = documentXml('<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>');
  const rels = relationshipsXml(
    rel('rH', base + 'header', 'header1.xml') +
    rel('rH', base + 'header', 'header2.xml')
  );
  assert.throws(() => extractSectionMapFromXml(document, rels), {
    code: 'DUPLICATE_RELATIONSHIP_ID'
  });
});
