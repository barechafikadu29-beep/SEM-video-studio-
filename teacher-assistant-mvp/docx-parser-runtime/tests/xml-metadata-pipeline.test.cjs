'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeDocxMetadataParts, relationshipPartName } = require('../xml-metadata-pipeline.cjs');

const OPC_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT_TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const WORD_REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const OFFICE_REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const MAIN_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';

function parts(mainPart = 'word/document.xml') {
  const rootRels = Buffer.from(
    '<Relationships xmlns="' + OPC_REL_NS + '">' +
      '<Relationship Id="rDoc" Type="' + OFFICE_REL + '" Target="' + mainPart + '"/>' +
    '</Relationships>',
    'utf8'
  );
  const types = Buffer.from(
    '<Types xmlns="' + CONTENT_TYPES_NS + '">' +
      '<Override PartName="/' + mainPart + '" ContentType="' + MAIN_CONTENT_TYPE + '"/>' +
    '</Types>',
    'utf8'
  );
  const document = Buffer.from(
    '<w:document xmlns:w="' + WORD_NS + '" xmlns:r="' + WORD_REL_NS + '">' +
      '<w:body><w:p><w:pPr><w:sectPr>' +
        '<w:headerReference w:type="default" r:id="rHeader"/>' +
      '</w:sectPr></w:pPr></w:p>' +
      '<w:sectPr><w:footerReference w:type="first" r:id="rFooter"/></w:sectPr>' +
      '</w:body></w:document>',
    'utf8'
  );
  const documentRels = Buffer.from(
    '<Relationships xmlns="' + OPC_REL_NS + '">' +
      '<Relationship Id="rHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
      '<Relationship Id="rFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    '</Relationships>',
    'utf8'
  );
  return new Map([
    ['_rels/.rels', rootRels],
    ['[Content_Types].xml', types],
    [mainPart, document],
    [relationshipPartName(mainPart), documentRels]
  ]);
}

test('derives relationship part paths for root and nested main document parts', () => {
  assert.equal(relationshipPartName('word/document.xml'), 'word/_rels/document.xml.rels');
  assert.equal(relationshipPartName('document.xml'), '_rels/document.xml.rels');
  assert.equal(relationshipPartName('custom/path/main.xml'), 'custom/path/_rels/main.xml.rels');
});

test('analyzes four bounded metadata parts and maps header/footer references', () => {
  const result = analyzeDocxMetadataParts(parts());
  assert.equal(result.mainDocument.partName, 'word/document.xml');
  assert.equal(result.documentRelationshipsPart, 'word/_rels/document.xml.rels');
  assert.equal(result.sectionCount, 2);
  assert.equal(result.sectionMap.parts.length, 2);
  assert.deepEqual(result.sectionMap.parts.map(p => p.partName), [
    'word/header1.xml',
    'word/footer1.xml'
  ]);
});

test('supports a non-default main document path and resolves its related parts relative to it', () => {
  const result = analyzeDocxMetadataParts(parts('custom/path/main.xml'));
  assert.equal(result.mainDocument.partName, 'custom/path/main.xml');
  assert.equal(result.documentRelationshipsPart, 'custom/path/_rels/main.xml.rels');
  assert.deepEqual(result.sectionMap.parts.map(p => p.partName), [
    'custom/path/header1.xml',
    'custom/path/footer1.xml'
  ]);
});

test('fails closed when a required metadata part is absent', () => {
  const input = parts();
  input.delete('word/_rels/document.xml.rels');
  assert.throws(() => analyzeDocxMetadataParts(input), {
    code: 'MISSING_REQUIRED_PACKAGE_PART'
  });
});

test('rejects external header/footer targets and invalid package metadata', () => {
  const input = parts();
  input.set('word/_rels/document.xml.rels', Buffer.from(
    '<Relationships xmlns="' + OPC_REL_NS + '">' +
      '<Relationship Id="rHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="https://example.test/header.xml" TargetMode="External"/>' +
      '<Relationship Id="rFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    '</Relationships>',
    'utf8'
  ));
  assert.throws(() => analyzeDocxMetadataParts(input), { code: 'EXTERNAL_RELATIONSHIP' });

  const invalid = parts();
  invalid.set('[Content_Types].xml', Buffer.from('<Types/>'));
  assert.throws(() => analyzeDocxMetadataParts(invalid), { code: 'INVALID_CONTENT_TYPES_ROOT' });
});

test('rejects oversized metadata part maps', () => {
  const input = parts();
  input.set('unexpected.xml', Buffer.from('<root/>'));
  assert.throws(() => analyzeDocxMetadataParts(input), { code: 'INVALID_METADATA_PART_SET' });
});
