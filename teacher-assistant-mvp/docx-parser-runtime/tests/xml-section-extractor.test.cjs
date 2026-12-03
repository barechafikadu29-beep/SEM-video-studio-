'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractSectionDescriptors } = require('../xml-section-extractor.cjs');
const { buildSectionMap } = require('../../docx-section-map.cjs');
const { parseRelationshipsPart, OPC_REL_NS } = require('../xml-relationships-extractor.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function documentXml(body) {
  return Buffer.from(
    '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '"><w:body>' +
    body +
    '</w:body></w:document>',
    'utf8'
  );
}

test('extracts ordered paragraph and final-body section properties', () => {
  const xml = documentXml(
    '<w:p><w:pPr><w:sectPr>' +
      '<w:headerReference w:type="default" r:id="rId1"/>' +
      '<w:headerReference w:type="first" r:id="rId2"/>' +
      '<w:footerReference w:type="even" r:id="rId3"/>' +
    '</w:sectPr></w:pPr></w:p>' +
    '<w:sectPr><w:footerReference w:type="default" r:id="rId4"/></w:sectPr>'
  );
  const result = extractSectionDescriptors(xml);
  assert.equal(result.sectionCount, 2);
  assert.deepEqual(result.sections[0], {
    sectionIndex: 0,
    references: [
      { kind: 'header', variant: 'default', relationshipId: 'rId1' },
      { kind: 'header', variant: 'first', relationshipId: 'rId2' },
      { kind: 'footer', variant: 'even', relationshipId: 'rId3' }
    ]
  });
  assert.deepEqual(result.sections[1], {
    sectionIndex: 1,
    references: [{ kind: 'footer', variant: 'default', relationshipId: 'rId4' }]
  });
  assert.deepEqual(result.warnings, []);
});

test('supports strict WordprocessingML and relationship namespaces', () => {
  const strictW = 'http://purl.oclc.org/ooxml/wordprocessingml/main';
  const strictR = 'http://purl.oclc.org/ooxml/officeDocument/relationships';
  const xml = Buffer.from(
    '<d:document xmlns:d="' + strictW + '" xmlns:x="' + strictR + '">' +
    '<d:body><d:sectPr><d:headerReference d:type="even" x:id="header_1"/>' +
    '</d:sectPr></d:body></d:document>',
    'utf8'
  );
  const result = extractSectionDescriptors(xml);
  assert.equal(result.sections[0].references[0].relationshipId, 'header_1');
  assert.equal(result.sections[0].references[0].variant, 'even');
});

test('records warnings for missing or unsupported reference attributes', () => {
  const xml = documentXml(
    '<w:sectPr>' +
      '<w:headerReference w:type="odd" r:id="rId1"/>' +
      '<w:footerReference w:type="default"/>' +
    '</w:sectPr>'
  );
  const result = extractSectionDescriptors(xml);
  assert.equal(result.sections[0].references.length, 0);
  assert.deepEqual(result.warnings.map(w => w.code), [
    'INVALID_OR_MISSING_SECTION_VARIANT',
    'INVALID_OR_MISSING_SECTION_RELATIONSHIP_ID'
  ]);
});

test('rejects duplicate header/footer variants within one section', () => {
  const xml = documentXml(
    '<w:sectPr>' +
      '<w:headerReference w:type="default" r:id="rId1"/>' +
      '<w:headerReference w:type="default" r:id="rId2"/>' +
    '</w:sectPr>'
  );
  assert.throws(() => extractSectionDescriptors(xml), {
    code: 'DUPLICATE_SECTION_REFERENCE_VARIANT'
  });
});

test('requires final body section properties to be the last body child', () => {
  const xml = documentXml('<w:sectPr/><w:p/>');
  assert.throws(() => extractSectionDescriptors(xml), {
    code: 'INVALID_FINAL_SECTION_PROPERTIES'
  });
});

test('rejects section properties in unsupported locations', () => {
  const xml = documentXml('<w:tbl><w:sectPr/></w:tbl>');
  assert.throws(() => extractSectionDescriptors(xml), {
    code: 'INVALID_SECTION_PROPERTIES_LOCATION'
  });
});

test('rejects a missing body or a non-WordprocessingML root', () => {
  assert.throws(
    () => extractSectionDescriptors(Buffer.from('<root/>')),
    { code: 'INVALID_WORD_DOCUMENT_ROOT' }
  );
  assert.throws(
    () => extractSectionDescriptors(Buffer.from('<w:document xmlns:w="' + W + '"/>')),
    { code: 'INVALID_WORD_DOCUMENT_BODY' }
  );
});

test('rejects more than 200 sections', () => {
  const sections = Array.from({ length: 201 }, () => '<w:p><w:pPr><w:sectPr/></w:pPr></w:p>').join('');
  assert.throws(() => extractSectionDescriptors(documentXml(sections)), {
    code: 'XML_SECTION_LIMIT'
  });
});


test('feeds extracted section descriptors into the pure header/footer mapper', () => {
  const xml = documentXml(
    '<w:p><w:pPr><w:sectPr>' +
      '<w:headerReference w:type="default" r:id="rIdHeader"/>' +
      '<w:footerReference w:type="first" r:id="rIdFooter"/>' +
    '</w:sectPr></w:pPr></w:p>' +
    '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/></w:sectPr>'
  );
  const extracted = extractSectionDescriptors(xml);
  const relationshipsXml = Buffer.from(
    '<Relationships xmlns="' + OPC_REL_NS + '">' +
      '<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
      '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    '</Relationships>',
    'utf8'
  );
  const relationships = parseRelationshipsPart(relationshipsXml);
  const mapped = buildSectionMap(extracted.sections, relationships);
  assert.equal(mapped.sections.length, 2);
  assert.equal(mapped.parts.length, 2);
  assert.equal(mapped.sections[0].references[0].partName, 'word/header1.xml');
  assert.equal(mapped.sections[0].references[1].partName, 'word/footer1.xml');
  assert.equal(mapped.sections[1].references[0].partName, 'word/header1.xml');
  assert.deepEqual(mapped.warnings, []);
});
