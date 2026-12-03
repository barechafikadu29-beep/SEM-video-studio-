'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveInternalTarget,
  indexRelationships
} = require('../docx-opc-relationships.cjs');

test('resolves internal targets relative to the source part', () => {
  assert.equal(
    resolveInternalTarget('word/document.xml', 'header1.xml'),
    'word/header1.xml'
  );
  assert.equal(
    resolveInternalTarget('word/document.xml', '../customXml/item1.xml'),
    'customXml/item1.xml'
  );
  assert.equal(
    resolveInternalTarget('', 'word/document.xml'),
    'word/document.xml'
  );
});

test('normalizes literal dot segments without allowing package-root escape', () => {
  assert.equal(
    resolveInternalTarget('word/document.xml', './header1.xml'),
    'word/header1.xml'
  );
  assert.equal(
    resolveInternalTarget('word/document.xml', '../header1.xml'),
    'header1.xml'
  );
  assert.throws(
    () => resolveInternalTarget('word/document.xml', '../../outside.xml'),
    { code: 'UNSAFE_RELATIONSHIP_TARGET' }
  );
  assert.throws(
    () => resolveInternalTarget('', '../outside.xml'),
    { code: 'UNSAFE_RELATIONSHIP_TARGET' }
  );
});

test('rejects external relationships and absolute or scheme-based targets', () => {
  for (const targetMode of ['External', 'external', 'http://example.test/a']) {
    assert.throws(
      () => resolveInternalTarget('word/document.xml', 'header1.xml', targetMode),
      { code: 'EXTERNAL_RELATIONSHIP' }
    );
  }
  for (const target of [
    '/word/header1.xml',
    '\\\\server\\share\\header.xml',
    '//example.test/header.xml',
    'https://example.test/header.xml',
    'file:///etc/passwd',
    'C:/temp/header.xml'
  ]) {
    assert.throws(
      () => resolveInternalTarget('word/document.xml', target),
      { code: 'UNSAFE_RELATIONSHIP_TARGET' }
    );
  }
});

test('rejects encoded traversal, separators, NULs and double encoding', () => {
  for (const target of [
    '%2e%2e/header.xml',
    '%2E./header.xml',
    'word%2fheader.xml',
    'word%5Cheader.xml',
    'header%00.xml',
    '%252e%252e/header.xml',
    'header%3Astream.xml',
    'header%252Fchild.xml'
  ]) {
    assert.throws(
      () => resolveInternalTarget('word/document.xml', target),
      error => ['UNSAFE_RELATIONSHIP_TARGET', 'INVALID_RELATIONSHIP_TARGET'].includes(error.code)
    );
  }
});

test('rejects ambiguous URI components and malformed path segments', () => {
  for (const target of [
    'header.xml?download=1',
    'header.xml#fragment',
    'word//header.xml',
    'word/',
    '',
    'header%ZZ.xml'
  ]) {
    assert.throws(() => resolveInternalTarget('word/document.xml', target));
  }
});

test('accepts ordinary percent-encoded UTF-8 path characters', () => {
  assert.equal(
    resolveInternalTarget('word/document.xml', 'caf%C3%A9.xml'),
    'word/café.xml'
  );
});

test('validates source part names before resolving a target', () => {
  for (const source of [
    '/word/document.xml',
    'word//document.xml',
    'word/../document.xml',
    'word\\document.xml',
    'word/%64ocument.xml',
    'word/document.xml?x',
    'word/document.xml#x',
    'word/C:document.xml'
  ]) {
    assert.throws(
      () => resolveInternalTarget(source, 'header.xml'),
      { code: 'INVALID_RELATIONSHIP_SOURCE' }
    );
  }
});

test('indexes relationships and preserves relationship metadata', () => {
  const relationships = [
    { id: 'rId1', type: 'header', target: 'header1.xml', targetMode: 'Internal' },
    { id: 'rId2', type: 'footer', target: 'footer1.xml' }
  ];
  const index = indexRelationships(relationships);
  assert.equal(index.size, 2);
  assert.deepEqual(index.get('rId1'), relationships[0]);
  assert.equal(index.get('rId2').target, 'footer1.xml');
});

test('rejects duplicate or malformed relationship IDs and incomplete entries', () => {
  assert.throws(
    () => indexRelationships([
      { id: 'rId1', type: 'header', target: 'header1.xml' },
      { id: 'rId1', type: 'footer', target: 'footer1.xml' }
    ]),
    { code: 'DUPLICATE_RELATIONSHIP_ID' }
  );

  for (const relationships of [
    [{ id: 'bad id', type: 'header', target: 'header.xml' }],
    [{ id: '', type: 'header', target: 'header.xml' }],
    [{ id: 'rId1', type: '', target: 'header.xml' }],
    [{ id: 'rId1', type: 'header', target: '' }],
    [null],
    [42]
  ]) {
    assert.throws(
      () => indexRelationships(relationships),
      { code: 'INVALID_RELATIONSHIP' }
    );
  }
});

test('rejects invalid relationship collections and excessive counts', () => {
  assert.throws(
    () => indexRelationships(null),
    { code: 'INVALID_RELATIONSHIP_SET' }
  );
  assert.throws(
    () => indexRelationships(new Array(2001).fill({ id: 'rId1', type: 'header', target: 'header.xml' })),
    { code: 'INVALID_RELATIONSHIP_SET' }
  );
});
