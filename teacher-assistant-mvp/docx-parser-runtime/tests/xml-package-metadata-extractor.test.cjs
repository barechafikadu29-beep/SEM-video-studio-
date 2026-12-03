'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseContentTypesPart,
  resolveMainDocumentPart,
  CONTENT_TYPES_NS,
  DOCX_MAIN_CONTENT_TYPE
} = require('../xml-package-metadata-extractor.cjs');

const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OFFICE_REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';

function rootRelationships(entries) {
  return Buffer.from('<Relationships xmlns="' + REL_NS + '">' + entries + '</Relationships>', 'utf8');
}

function contentTypes(entries) {
  return Buffer.from('<Types xmlns="' + CONTENT_TYPES_NS + '">' + entries + '</Types>', 'utf8');
}

test('parses default and override content types with canonical part names', () => {
  const result = parseContentTypesPart(contentTypes(
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="' + DOCX_MAIN_CONTENT_TYPE + '"/>'
  ));
  assert.equal(result.count, 2);
  assert.equal(result.defaults.get('xml'), 'application/xml');
  assert.equal(result.overrides.get('word/document.xml'), DOCX_MAIN_CONTENT_TYPE);
});

test('rejects duplicate defaults, duplicate overrides and unsafe override paths', () => {
  assert.throws(() => parseContentTypesPart(contentTypes(
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="XML" ContentType="text/xml"/>'
  )), { code: 'DUPLICATE_CONTENT_TYPE_DEFAULT' });
  assert.throws(() => parseContentTypesPart(contentTypes(
    '<Override PartName="/word/document.xml" ContentType="' + DOCX_MAIN_CONTENT_TYPE + '"/>' +
    '<Override PartName="/word/document.xml" ContentType="' + DOCX_MAIN_CONTENT_TYPE + '"/>'
  )), { code: 'DUPLICATE_CONTENT_TYPE_OVERRIDE' });
  assert.throws(() => parseContentTypesPart(contentTypes(
    '<Override PartName="/../evil.xml" ContentType="application/xml"/>'
  )), { code: 'UNSAFE_RELATIONSHIP_TARGET' });
});

test('resolves the main document part from package relationship and content type', () => {
  const root = rootRelationships(
    '<Relationship Id="rDoc" Type="' + OFFICE_REL + '" Target="word/document.xml"/>'
  );
  const types = contentTypes(
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="' + DOCX_MAIN_CONTENT_TYPE + '"/>'
  );
  assert.deepEqual(resolveMainDocumentPart(root, types), {
    partName: 'word/document.xml',
    contentType: DOCX_MAIN_CONTENT_TYPE
  });
});

test('requires an explicit override for the main document content type', () => {
  const root = rootRelationships(
    '<Relationship Id="rDoc" Type="' + OFFICE_REL + '" Target="word/document.xml"/>'
  );
  const types = contentTypes(
    '<Default Extension="xml" ContentType="' + DOCX_MAIN_CONTENT_TYPE + '"/>'
  );
  assert.throws(() => resolveMainDocumentPart(root, types), {
    code: 'MISSING_MAIN_DOCUMENT_CONTENT_TYPE_OVERRIDE'
  });
});

test('supports strict officeDocument relationship type', () => {
  const strictOfficeRel =
    'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument';
  const root = rootRelationships(
    '<Relationship Id="rDoc" Type="' + strictOfficeRel + '" Target="word/document.xml" TargetMode="Internal"/>'
  );
  const types = contentTypes(
    '<Override PartName="/word/document.xml" ContentType="' + DOCX_MAIN_CONTENT_TYPE + '"/>'
  );
  assert.equal(resolveMainDocumentPart(root, types).partName, 'word/document.xml');
});

test('rejects external, missing, duplicate or macro-enabled main document relationships', () => {
  const types = contentTypes(
    '<Override PartName="/word/document.xml" ContentType="' + DOCX_MAIN_CONTENT_TYPE + '"/>'
  );
  assert.throws(() => resolveMainDocumentPart(
    rootRelationships('<Relationship Id="rDoc" Type="' + OFFICE_REL + '" Target="https://example.test/doc.xml" TargetMode="External"/>'),
    types
  ), { code: 'EXTERNAL_RELATIONSHIP' });
  assert.throws(() => resolveMainDocumentPart(rootRelationships(''), types), {
    code: 'INVALID_OFFICE_DOCUMENT_RELATIONSHIP'
  });
  assert.throws(() => resolveMainDocumentPart(
    rootRelationships(
      '<Relationship Id="r1" Type="' + OFFICE_REL + '" Target="word/document.xml"/>' +
      '<Relationship Id="r2" Type="' + OFFICE_REL + '" Target="word/other.xml"/>'
    ),
    types
  ), { code: 'INVALID_OFFICE_DOCUMENT_RELATIONSHIP' });
  const macroTypes = contentTypes(
    '<Override PartName="/word/document.xml" ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"/>'
  );
  assert.throws(() => resolveMainDocumentPart(
    rootRelationships('<Relationship Id="rDoc" Type="' + OFFICE_REL + '" Target="word/document.xml"/>'),
    macroTypes
  ), { code: 'UNSUPPORTED_MAIN_DOCUMENT_CONTENT_TYPE' });
});

test('rejects malformed content type roots and unsupported child elements', () => {
  assert.throws(() => parseContentTypesPart(Buffer.from('<root/>')), {
    code: 'INVALID_CONTENT_TYPES_ROOT'
  });
  assert.throws(() => parseContentTypesPart(contentTypes('<Unexpected/>')), {
    code: 'UNSUPPORTED_CONTENT_TYPE_ELEMENT'
  });
});
