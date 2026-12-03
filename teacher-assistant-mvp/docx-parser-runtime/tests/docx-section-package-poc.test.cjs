'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const { extractDocxSectionMap } = require('../../docx-section-package-poc.cjs');
const { extractDocxSections } = require('../../docx-section-xml-poc.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P = 'http://schemas.openxmlformats.org/package/2006/relationships';
const base = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

async function makeDocx(documentXml, relationshipsXml) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file('_rels/.rels', '<Relationships xmlns="' + P + '"/>');
  zip.file('word/document.xml', documentXml);
  if (relationshipsXml !== null) zip.file('word/_rels/document.xml.rels', relationshipsXml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
function docXml(body) {
  return '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '"><w:body>' + body + '</w:body></w:document>';
}
function rels(target, mode = '') {
  return '<Relationships xmlns="' + P + '"><Relationship Id="rH" Type="' + base +
    'header" Target="' + target + '"' + (mode ? ' TargetMode="' + mode + '"' : '') + '/></Relationships>';
}

test('ignores foreign paragraph-property extensions after section properties with a warning', () => {
  const xml = Buffer.from(
    '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '" xmlns:x="urn:vendor:extension">' +
    '<w:body><w:p><w:pPr><w:sectPr/><x:vendorProperty/></w:pPr></w:p><w:sectPr/></w:body></w:document>',
    'utf8'
  );
  const result = extractDocxSections(xml);
  assert.equal(result.sections.length, 2);
  assert.deepEqual(result.warnings, [{
    code: 'IGNORED_FOREIGN_PARAGRAPH_PROPERTY_EXTENSION',
    sectionIndex: 0
  }]);
});

test('warns when WordprocessingML paragraph properties follow section properties', () => {
  const xml = Buffer.from(
    '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '">' +
    '<w:body><w:p><w:pPr><w:sectPr/><w:keepNext/></w:pPr></w:p><w:sectPr/></w:body></w:document>',
    'utf8'
  );
  const result = extractDocxSections(xml);
  assert.equal(result.sections.length, 2);
  assert.deepEqual(result.warnings, [{
    code: 'NONCANONICAL_PARAGRAPH_PROPERTY_ORDER',
    sectionIndex: 0,
    trailingWordPropertyNames: ['keepNext']
  }]);
});

test('reads main document and relationships from a DOCX ZIP entirely in memory', async () => {
  const archive = await makeDocx(
    docXml('<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>'),
    rels('header1.xml')
  );
  const result = extractDocxSectionMap(archive);
  assert.equal(result.sections.length, 1);
  assert.deepEqual(result.sections[0].references, [
    { kind: 'header', variant: 'default', relationshipId: 'rH', partName: 'word/header1.xml' }
  ]);
  assert.deepEqual(result.parts.map(part => part.partName), ['word/header1.xml']);
});

test('rejects missing document relationship part and invalid DOCX package input', async () => {
  const archive = await makeDocx(docXml('<w:sectPr/>'), null);
  assert.throws(() => extractDocxSectionMap(archive), { code: 'MISSING_DOCX_PART' });
  assert.throws(() => extractDocxSectionMap(Buffer.from('not a zip')), { code: 'INVALID_ZIP' });
});

test('rejects external and traversal header targets from the DOCX package', async () => {
  const document = docXml('<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>');
  const external = await makeDocx(document, rels('https://example.invalid/header.xml', 'External'));
  assert.throws(() => extractDocxSectionMap(external), { code: 'EXTERNAL_RELATIONSHIP' });

  const traversal = await makeDocx(document, rels('../../outside.xml'));
  assert.throws(() => extractDocxSectionMap(traversal), { code: 'UNSAFE_RELATIONSHIP_TARGET' });
});

test('honors bounded requested-part limits', async () => {
  const archive = await makeDocx(
    docXml('<w:sectPr/>'),
    rels('header1.xml')
  );
  assert.throws(() => extractDocxSectionMap(archive, {
    partLimits: { maxPartBytes: 8 }
  }), { code: 'DOCX_PART_SIZE_LIMIT' });
});


test('maps even-page headers and first-page footers to distinct internal parts', async () => {
  const document = docXml(
    '<w:sectPr>' +
    '<w:headerReference w:type="even" r:id="rEven"/>' +
    '<w:footerReference w:type="first" r:id="rFirst"/>' +
    '</w:sectPr>'
  );
  const relationships =
    '<Relationships xmlns="' + P + '">' +
    '<Relationship Id="rEven" Type="' + base + 'header" Target="headerEven.xml"/>' +
    '<Relationship Id="rFirst" Type="' + base + 'footer" Target="footerFirst.xml"/>' +
    '</Relationships>';
  const result = extractDocxSectionMap(await makeDocx(document, relationships));
  assert.deepEqual(result.sections[0].references, [
    { kind: 'header', variant: 'even', relationshipId: 'rEven', partName: 'word/headerEven.xml' },
    { kind: 'footer', variant: 'first', relationshipId: 'rFirst', partName: 'word/footerFirst.xml' }
  ]);
  assert.deepEqual(result.parts.map(part => part.partName), [
    'word/headerEven.xml',
    'word/footerFirst.xml'
  ]);
});

test('rejects duplicate relationship IDs before section mapping', async () => {
  const document = docXml('<w:sectPr><w:headerReference r:id="rH"/></w:sectPr>');
  const relationships =
    '<Relationships xmlns="' + P + '">' +
    '<Relationship Id="rH" Type="' + base + 'header" Target="header1.xml"/>' +
    '<Relationship Id="rH" Type="' + base + 'header" Target="header2.xml"/>' +
    '</Relationships>';
  const archive = await makeDocx(document, relationships);
  assert.throws(() => extractDocxSectionMap(archive), { code: 'DUPLICATE_RELATIONSHIP_ID' });
});


test('maps Strict OOXML section and package relationship namespaces', async () => {
  const strictWord = 'http://purl.oclc.org/ooxml/wordprocessingml/main';
  const strictOfficeRel = 'http://purl.oclc.org/ooxml/officeDocument/relationships';
  const strictPackageRel = 'http://purl.oclc.org/ooxml/package/relationships';
  const document =
    '<w:document xmlns:w="' + strictWord + '" xmlns:r="' + strictOfficeRel + '">' +
    '<w:body><w:sectPr><w:headerReference w:type="default" r:id="strictHeader"/></w:sectPr></w:body>' +
    '</w:document>';
  const relationships =
    '<Relationships xmlns="' + strictPackageRel + '">' +
    '<Relationship Id="strictHeader" Type="' + strictOfficeRel + '/header" Target="header-strict.xml"/>' +
    '</Relationships>';
  const result = extractDocxSectionMap(await makeDocx(document, relationships));
  assert.deepEqual(result.sections[0].references, [
    { kind: 'header', variant: 'default', relationshipId: 'strictHeader', partName: 'word/header-strict.xml' }
  ]);
  assert.deepEqual(result.parts.map(part => part.partName), ['word/header-strict.xml']);
});
