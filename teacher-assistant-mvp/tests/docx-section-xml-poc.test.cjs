'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractDocxSections } = require('../docx-section-xml-poc.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xml(body, namespaces = `xmlns:w="${W}" xmlns:r="${R}"`) {
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:document ${namespaces}><w:body>${body}</w:body></w:document>`, 'utf8');
}

test('extracts ordered paragraph-level and final body-level section references', () => {
  const input = xml(
    '<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rHeader1"/></w:sectPr></w:pPr></w:p>' +
    '<w:p><w:pPr><w:sectPr><w:footerReference r:id="rFooter1"/></w:sectPr></w:pPr></w:p>' +
    '<w:sectPr><w:headerReference w:type="first" r:id="rHeader2"/><w:footerReference w:type="even" r:id="rFooter2"/></w:sectPr>'
  );
  const result = extractDocxSections(input);
  assert.equal(result.sections.length, 3);
  assert.deepEqual(result.sections.map(section => section.sectionIndex), [0, 1, 2]);
  assert.deepEqual(result.sections[0].references, [
    { kind: 'header', variant: 'default', relationshipId: 'rHeader1' }
  ]);
  assert.deepEqual(result.sections[1].references, [
    { kind: 'footer', variant: 'default', relationshipId: 'rFooter1' }
  ]);
  assert.deepEqual(result.sections[2].references, [
    { kind: 'header', variant: 'first', relationshipId: 'rHeader2' },
    { kind: 'footer', variant: 'even', relationshipId: 'rFooter2' }
  ]);
});

test('supports strict OOXML namespaces and default header/footer variants', () => {
  const strictW = 'http://purl.oclc.org/ooxml/wordprocessingml/main';
  const strictR = 'http://purl.oclc.org/ooxml/officeDocument/relationships';
  const input = xml(
    '<w:sectPr><w:headerReference r:id="rId1"/><w:footerReference r:id="rId2"/></w:sectPr>',
    `xmlns:w="${strictW}" xmlns:r="${strictR}"`
  );
  const result = extractDocxSections(input);
  assert.deepEqual(result.sections[0].references, [
    { kind: 'header', variant: 'default', relationshipId: 'rId1' },
    { kind: 'footer', variant: 'default', relationshipId: 'rId2' }
  ]);
});

test('reports missing relationship IDs and unsupported reference variants', () => {
  const input = xml(
    '<w:sectPr><w:headerReference w:type="odd" r:id="rId1"/>' +
    '<w:footerReference w:type="default"/></w:sectPr>'
  );
  const result = extractDocxSections(input);
  assert.equal(result.sections[0].references.length, 0);
  assert.deepEqual(result.warnings.map(warning => warning.code), [
    'INVALID_SECTION_REFERENCE_VARIANT',
    'MISSING_SECTION_RELATIONSHIP_ID'
  ]);
});

test('creates a final empty section when body-level sectPr is absent', () => {
  const result = extractDocxSections(xml('<w:p><w:r><w:t>Text</w:t></w:r></w:p>'));
  assert.equal(result.sections.length, 1);
  assert.deepEqual(result.sections[0].references, []);
});

test('rejects wrong document roots and missing bodies', () => {
  assert.throws(() => extractDocxSections(Buffer.from('<root/>')), {
    code: 'INVALID_DOCUMENT_ROOT'
  });
  assert.throws(() => extractDocxSections(Buffer.from(
    `<w:document xmlns:w="${W}"/>`
  )), { code: 'INVALID_DOCUMENT_BODY' });
});

test('rejects multiple body section properties and a non-final body sectPr', () => {
  assert.throws(() => extractDocxSections(xml(
    '<w:sectPr/><w:sectPr/>'
  )), { code: 'DUPLICATE_BODY_SECTION_PROPERTIES' });
  assert.throws(() => extractDocxSections(xml(
    '<w:sectPr/><w:p/>'
  )), { code: 'BODY_SECTION_PROPERTIES_NOT_LAST' });
});

test('rejects duplicate section reference variants and warns on noncanonical paragraph property order', () => {
  assert.throws(() => extractDocxSections(xml(
    '<w:sectPr><w:headerReference r:id="r1"/><w:headerReference r:id="r2"/></w:sectPr>'
  )), { code: 'DUPLICATE_SECTION_REFERENCE' });
  const result = extractDocxSections(xml(
    '<w:p><w:pPr><w:sectPr/><w:spacing w:after="0"/></w:pPr></w:p>'
  ));
  assert.deepEqual(result.warnings, [{
    code: 'NONCANONICAL_PARAGRAPH_PROPERTY_ORDER',
    sectionIndex: 0,
    trailingWordPropertyNames: ['spacing']
  }]);
});

test('enforces the maximum section count', () => {
  const breaks = Array.from({ length: 200 }, () =>
    '<w:p><w:pPr><w:sectPr/></w:pPr></w:p>'
  ).join('');
  assert.throws(() => extractDocxSections(xml(breaks)), {
    code: 'SECTION_LIMIT'
  });
});
