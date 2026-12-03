'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const {
  extractDocxHeaderFooterPackage,
  mergeDocxHeaderFooterPackage
} = require('../../docx-header-footer-package-poc.cjs');
const { mergeHeaderFooterBlocks } = require('../../docx-header-footer-model.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P = 'http://schemas.openxmlformats.org/package/2006/relationships';
const base = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

function docXml(body) {
  return '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '"><w:body>' + body + '</w:body></w:document>';
}
function relationship(id, kind, target) {
  return '<Relationship Id="' + id + '" Type="' + base + kind + '" Target="' + target + '"/>';
}
async function makeDocx({ body, relationships, parts = {} }) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file('_rels/.rels', '<Relationships xmlns="' + P + '"/>');
  zip.file('word/document.xml', docXml(body));
  zip.file('word/_rels/document.xml.rels', '<Relationships xmlns="' + P + '">' + relationships + '</Relationships>');
  for (const [name, content] of Object.entries(parts)) zip.file(name, content);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
function bodyModel() {
  return {
    schemaVersion: 1,
    source: { format: 'docx', parser: 'Mammoth', parserVersion: '1.13.0' },
    document: { title: 'Sample lesson' },
    blocks: [{ id: 'body-0', kind: 'paragraph', text: 'Body content', order: 0 }]
  };
}

test('loads and normalizes header/footer XML parts from the DOCX ZIP', async () => {
  const archive = await makeDocx({
    body: '<w:sectPr><w:headerReference r:id="rH"/><w:footerReference r:id="rF"/></w:sectPr>',
    relationships: relationship('rH', 'header', 'header1.xml') + relationship('rF', 'footer', 'footer1.xml'),
    parts: {
      'word/header1.xml': '<w:hdr xmlns:w="' + W + '"><w:p><w:r><w:t>TechZone Academy</w:t></w:r></w:p></w:hdr>',
      'word/footer1.xml': '<w:ftr xmlns:w="' + W + '"><w:p><w:r><w:t>Page footer</w:t></w:r></w:p></w:ftr>'
    }
  });
  const result = extractDocxHeaderFooterPackage(archive);
  assert.equal(result.headerFooterParts.length, 2);
  assert.deepEqual(result.headerFooterParts.map(part => [part.kind, part.blocks[0].text]), [
    ['header', 'TechZone Academy'],
    ['footer', 'Page footer']
  ]);
  const merged = mergeDocxHeaderFooterPackage(archive, bodyModel());
  assert.ok(merged.model.blocks.some(block => block.kind === 'header'));
  assert.ok(merged.model.blocks.some(block => block.kind === 'footer'));
  assert.ok(merged.model.blocks.some(block => block.text === 'TechZone Academy'));
  assert.ok(merged.model.blocks.some(block => block.text === 'Page footer'));
  assert.equal(merged.sectionMap.sections.length, 1);
});

test('deduplicates shared header parts but preserves repeated section content', async () => {
  const archive = await makeDocx({
    body:
      '<w:p><w:pPr><w:sectPr><w:headerReference r:id="rH"/></w:sectPr></w:pPr></w:p>' +
      '<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>',
    relationships: relationship('rH', 'header', 'header1.xml'),
    parts: {
      'word/header1.xml': '<w:hdr xmlns:w="' + W + '"><w:p><w:r><w:t>Shared</w:t></w:r></w:p></w:hdr>'
    }
  });
  const result = extractDocxHeaderFooterPackage(archive);
  assert.equal(result.headerFooterParts.length, 1);
  const merged = mergeHeaderFooterBlocks(bodyModel(), result);
  assert.equal(merged.blocks.filter(block => block.text === 'Shared').length, 2);
});

test('rejects missing or mismatched header/footer package parts', async () => {
  const missing = await makeDocx({
    body: '<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>',
    relationships: relationship('rH', 'header', 'header1.xml')
  });
  assert.throws(() => extractDocxHeaderFooterPackage(missing), {
    code: 'MISSING_DOCX_PART'
  });

  const wrongRoot = await makeDocx({
    body: '<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>',
    relationships: relationship('rH', 'header', 'header1.xml'),
    parts: {
      'word/header1.xml': '<w:ftr xmlns:w="' + W + '"><w:p/></w:ftr>'
    }
  });
  assert.throws(() => extractDocxHeaderFooterPackage(wrongRoot), {
    code: 'INVALID_HEADER_FOOTER_ROOT'
  });
});

test('enforces per-part byte limits and rejects unsafe external relationships', async () => {
  const large = await makeDocx({
    body: '<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>',
    relationships: relationship('rH', 'header', 'header1.xml'),
    parts: {
      'word/header1.xml': '<w:hdr xmlns:w="' + W + '"><w:p><w:r><w:t>' + 'x'.repeat(200) + '</w:t></w:r></w:p></w:hdr>'
    }
  });
  assert.throws(() => extractDocxHeaderFooterPackage(large, {
    partLimits: { maxPartBytes: 100 }
  }), { code: 'DOCX_PART_SIZE_LIMIT' });

  const external = await makeDocx({
    body: '<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>',
    relationships: '<Relationship Id="rH" Type="' + base + 'header" Target="https://example.invalid" TargetMode="External"/>'
  });
  assert.throws(() => extractDocxHeaderFooterPackage(external), {
    code: 'EXTERNAL_RELATIONSHIP'
  });
});
