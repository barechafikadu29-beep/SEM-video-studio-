'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const {
  analyzeDocxBufferMetadata
} = require('../docx-buffer-metadata-pilot.cjs');

const OPC_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT_TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const WORD_REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const OFFICE_REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const MAIN_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';

async function syntheticDocx(options = {}) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml',
    '<Types xmlns="' + CONTENT_TYPES_NS + '">' +
      '<Override PartName="/word/document.xml" ContentType="' + MAIN_CONTENT_TYPE + '"/>' +
    '</Types>');
  zip.file('_rels/.rels',
    '<Relationships xmlns="' + OPC_REL_NS + '">' +
      '<Relationship Id="rDoc" Type="' + OFFICE_REL + '" Target="word/document.xml"/>' +
    '</Relationships>');
  zip.file('word/document.xml',
    '<w:document xmlns:w="' + WORD_NS + '" xmlns:r="' + WORD_REL_NS + '">' +
      '<w:body><w:p><w:pPr><w:sectPr>' +
        '<w:headerReference w:type="default" r:id="rHeader"/>' +
      '</w:sectPr></w:pPr></w:p>' +
      '<w:sectPr><w:footerReference w:type="first" r:id="rFooter"/></w:sectPr>' +
      '</w:body></w:document>');
  zip.file('word/_rels/document.xml.rels',
    '<Relationships xmlns="' + OPC_REL_NS + '">' +
      '<Relationship Id="rHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="' +
        (options.externalHeader ? 'https://example.test/header.xml" TargetMode="External' : 'header1.xml') + '"/>' +
      '<Relationship Id="rFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    '</Relationships>');
  zip.file('word/header1.xml',
    '<w:hdr xmlns:w="' + WORD_NS + '"><w:p><w:r><w:t>Header</w:t></w:r></w:p></w:hdr>');
  zip.file('word/footer1.xml',
    '<w:ftr xmlns:w="' + WORD_NS + '"><w:p><w:r><w:t>Footer</w:t></w:r></w:p></w:ftr>');
  if (options.omitDocumentRelationships) zip.remove('word/_rels/document.xml.rels');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

test('analyzes a synthetic DOCX buffer through ZIP preflight and XML metadata mapping', async () => {
  const input = await syntheticDocx();
  const result = analyzeDocxBufferMetadata(input);
  assert.equal(result.mainDocument.partName, 'word/document.xml');
  assert.equal(result.packagePartCount, 4);
  assert.ok(result.packagePartBytes > 0);
  assert.equal(result.sectionCount, 2);
  assert.deepEqual(result.sectionMap.parts.map(part => part.partName), [
    'word/header1.xml',
    'word/footer1.xml'
  ]);
});

test('rejects external header/footer targets without fetching them', async () => {
  const input = await syntheticDocx({ externalHeader: true });
  assert.throws(() => analyzeDocxBufferMetadata(input), {
    code: 'EXTERNAL_RELATIONSHIP'
  });
});

test('rejects missing relationship parts and reader size limits', async () => {
  const missing = await syntheticDocx({ omitDocumentRelationships: true });
  assert.throws(() => analyzeDocxBufferMetadata(missing), {
    code: 'MISSING_DOCX_PART'
  });

  const input = await syntheticDocx();
  assert.throws(() => analyzeDocxBufferMetadata(input, { maxPartBytes: 10 }), {
    code: 'DOCX_PART_SIZE_LIMIT'
  });
});
