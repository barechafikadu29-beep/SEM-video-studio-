'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseRelationshipsXml,
  MAX_RELATIONSHIPS
} = require('../docx-relationships-xml-poc.cjs');

const NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

function rels(children, namespace = NS) {
  return Buffer.from(`<?xml version="1.0"?><Relationships xmlns="${namespace}">${children}</Relationships>`, 'utf8');
}

test('parses a bounded OPC relationship set without resolving targets', () => {
  const index = parseRelationshipsXml(rels(
    '<Relationship Id="rHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
    '<Relationship Id="rLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.invalid" TargetMode="External"/>'
  ));
  assert.equal(index.size, 2);
  assert.equal(index.get('rHeader').target, 'header1.xml');
  assert.equal(index.get('rLink').targetMode, 'External');
});

test('supports strict OPC package relationship namespace', () => {
  const strict = 'http://purl.oclc.org/ooxml/package/relationships';
  const index = parseRelationshipsXml(rels(
    '<Relationship Id="r1" Type="http://purl.oclc.org/ooxml/officeDocument/relationships/header" Target="header1.xml"/>',
    strict
  ));
  assert.equal(index.get('r1').target, 'header1.xml');
});

test('rejects unsupported root and relationship element namespaces', () => {
  assert.throws(() => parseRelationshipsXml(Buffer.from('<Relationships/>')), {
    code: 'INVALID_RELATIONSHIPS_ROOT'
  });
  assert.throws(() => parseRelationshipsXml(rels(
    '<x:Relationship xmlns:x="urn:wrong" Id="r1" Type="type" Target="part.xml"/>'
  )), { code: 'INVALID_RELATIONSHIP_ELEMENT' });
});

test('rejects missing attributes, duplicate IDs and invalid target modes', () => {
  assert.throws(() => parseRelationshipsXml(rels(
    '<Relationship Id="r1" Type="type"/>'
  )), { code: 'INVALID_RELATIONSHIP' });
  assert.throws(() => parseRelationshipsXml(rels(
    '<Relationship Id="r1" Type="type" Target="a.xml"/>' +
    '<Relationship Id="r1" Type="type" Target="b.xml"/>'
  )), { code: 'DUPLICATE_RELATIONSHIP_ID' });
  assert.throws(() => parseRelationshipsXml(rels(
    '<Relationship Id="r1" Type="type" Target="a.xml" TargetMode="Remote"/>'
  )), { code: 'INVALID_RELATIONSHIP_TARGET_MODE' });
});

test('rejects oversized attributes, nested elements and excessive relationships', () => {
  assert.throws(() => parseRelationshipsXml(rels(
    '<Relationship Id="r1" Type="type" Target="' + 'x'.repeat(2049) + '"/>'
  )), { code: 'RELATIONSHIP_ATTRIBUTE_LIMIT' });
  assert.throws(() => parseRelationshipsXml(rels(
    '<Relationship Id="r1" Type="type" Target="a.xml"><Extra/></Relationship>'
  )), { code: 'INVALID_RELATIONSHIP_ELEMENT' });
  const many = Array.from({length:MAX_RELATIONSHIPS + 1},(_,i) =>
    '<Relationship Id="r' + i + '" Type="type" Target="a' + i + '.xml"/>'
  ).join('');
  assert.throws(() => parseRelationshipsXml(rels(many)), {
    code: 'RELATIONSHIP_LIMIT'
  });
});
