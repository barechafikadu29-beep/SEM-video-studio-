'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseRelationshipsPart,
  OPC_REL_NS
} = require('../xml-relationships-extractor.cjs');

function rels(entries) {
  return Buffer.from(
    '<Relationships xmlns="' + OPC_REL_NS + '">' + entries + '</Relationships>',
    'utf8'
  );
}

test('parses internal relationships into a strict ID index', () => {
  const index = parseRelationshipsPart(rels(
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml" TargetMode="Internal"/>'
  ));
  assert.equal(index.size, 2);
  assert.deepEqual(index.get('rId1'), {
    id: 'rId1',
    type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header',
    target: 'header1.xml',
    targetMode: undefined
  });
  assert.equal(index.get('rId2').targetMode, 'Internal');
});

test('retains external relationship metadata without fetching it', () => {
  const index = parseRelationshipsPart(rels(
    '<Relationship Id="rLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.test/" TargetMode="External"/>'
  ));
  assert.equal(index.get('rLink').targetMode, 'External');
  assert.equal(index.get('rLink').target, 'https://example.test/');
});

test('rejects duplicate IDs and incomplete relationship records', () => {
  assert.throws(() => parseRelationshipsPart(rels(
    '<Relationship Id="rId1" Type="type/header" Target="header1.xml"/>' +
    '<Relationship Id="rId1" Type="type/footer" Target="footer1.xml"/>'
  )), { code: 'DUPLICATE_RELATIONSHIP_ID' });
  assert.throws(() => parseRelationshipsPart(rels(
    '<Relationship Id="rId1" Type="type/header"/>'
  )), { code: 'INVALID_RELATIONSHIP' });
});

test('rejects invalid roots and unsupported relationship child elements', () => {
  assert.throws(
    () => parseRelationshipsPart(Buffer.from('<root/>')),
    { code: 'INVALID_RELATIONSHIPS_ROOT' }
  );
  assert.throws(
    () => parseRelationshipsPart(rels('<Unexpected/>')),
    { code: 'UNSUPPORTED_RELATIONSHIP_ELEMENT' }
  );
});

test('rejects more than 2,000 relationship entries', () => {
  const entries = Array.from({ length: 2001 }, (_, i) =>
    '<Relationship Id="r' + i + '" Type="type" Target="part' + i + '.xml"/>'
  ).join('');
  assert.throws(() => parseRelationshipsPart(rels(entries)), {
    code: 'RELATIONSHIP_COUNT_LIMIT'
  });
});
