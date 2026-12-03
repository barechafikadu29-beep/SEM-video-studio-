'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseXmlPart, DEFAULT_MAX_XML_BYTES } = require('../xml-parser-poc.cjs');

function xml(source, options) {
  return parseXmlPart(Buffer.from(source, 'utf8'), options);
}

test('parses namespace-aware XML and exposes namespaced elements', () => {
  const document = xml(
    '<?xml version="1.0"?><w:document xmlns:w="urn:word"><w:body><w:p>lesson</w:p></w:body></w:document>'
  );
  assert.equal(document.documentElement.localName, 'document');
  assert.equal(document.documentElement.namespaceURI, 'urn:word');
  assert.equal(document.getElementsByTagNameNS('urn:word', 'p').length, 1);
});

test('rejects every DOCTYPE before parsing, including external and internal entities', () => {
  const payloads = [
    '<!DOCTYPE root SYSTEM "file:///etc/passwd"><root/>',
    '<!DOCTYPE root PUBLIC "-//EXAMPLE//DTD TEST//EN" "https://example.test/a.dtd"><root/>',
    '<!DOCTYPE root [<!ENTITY x "expanded">]><root>&x;</root>',
    '<!DOCTYPE root [<!ENTITY % p SYSTEM "file:///etc/passwd">%p;]><root/>',
    '<root><!-- <!DOCTYPE decoy> --></root>'
  ];
  for (const payload of payloads) {
    assert.throws(() => xml(payload), { code: 'XML_DOCTYPE_FORBIDDEN' });
  }
});

test('rejects malformed XML and escalates recoverable parser diagnostics', () => {
  for (const payload of [
    '<root>',
    '<root><a></root>',
    '<root a="1" a="2"/>',
    '<root></root><second/>',
    '<root><a></a\njunk></root>'
  ]) {
    assert.throws(() => xml(payload), { code: 'XML_NOT_WELL_FORMED' });
  }
});

test('rejects invalid UTF-8 and non-Buffer inputs', () => {
  assert.throws(() => parseXmlPart('not a buffer'), { code: 'INVALID_XML_INPUT' });
  assert.throws(
    () => parseXmlPart(Buffer.from([0x3c, 0x72, 0x3e, 0xff, 0x3c, 0x2f, 0x72, 0x3e])),
    { code: 'INVALID_XML_ENCODING' }
  );
});

test('enforces a bounded XML byte size', () => {
  assert.equal(DEFAULT_MAX_XML_BYTES, 2 * 1024 * 1024);
  assert.throws(
    () => parseXmlPart(Buffer.from('<root/>'), { maxXmlBytes: 3 }),
    { code: 'XML_SIZE_LIMIT' }
  );
  assert.throws(
    () => parseXmlPart(Buffer.from('<root/>'), { maxXmlBytes: 0 }),
    { code: 'XML_SIZE_LIMIT' }
  );
});

test('rejects invalid numeric character references and illegal XML characters', () => {
  for (const payload of [
    '<root>&#0;</root>',
    '<root>&#x110000;</root>',
    '<root>&#xD800;</root>',
    '<root>&#x1;</root>'
  ]) {
    assert.throws(() => xml(payload), { code: 'XML_INVALID_CHARACTER_REFERENCE' });
  }
});

test('rejects custom entity references when DTD declarations are forbidden', () => {
  for (const name of ['customEntity', 'undefined']) {
    assert.throws(() => xml('<root>&' + name + ';</root>'), {
      code: 'XML_ENTITY_FORBIDDEN'
    });
  }
});

test('rejects unbound and incorrectly rebound namespace prefixes', () => {
  assert.throws(() => xml('<w:document><w:body/></w:document>'), {
    code: 'XML_NOT_WELL_FORMED'
  });
  assert.throws(
    () => xml('<root xmlns:xml="urn:not-the-xml-namespace"/>'),
    { code: 'XML_INVALID_NAMESPACE' }
  );
  assert.throws(
    () => xml('<root xmlns:p="urn:one"><p:item xmlns:p=""><p:child/></p:item></root>'),
    { code: 'XML_NOT_WELL_FORMED' }
  );
});

test('parses a bounded deep namespace chain without quadratic namespace copying', () => {
  const depth = 400;
  const opening = Array.from({ length: depth }, (_, i) =>
    '<n' + i + ':node xmlns:n' + i + '="urn:n' + i + '">'
  ).join('');
  const closing = Array.from({ length: depth }, (_, i) =>
    '</n' + (depth - i - 1) + ':node>'
  ).join('');
  const document = xml(opening + 'lesson' + closing, { resourceLimits: { maxDepth: 512 } });
  assert.equal(document.documentElement.localName, 'node');
  assert.equal(document.getElementsByTagNameNS('urn:n399', 'node').length, 1);
});

test('rejects an excessive attribute set before constructing a DOM', () => {
  const attributes = Array.from({ length: 3000 }, (_, i) => ' a' + i + '="v"').join('');
  assert.throws(() => xml('<root' + attributes + '/>'), { code: 'XML_ATTRIBUTE_LIMIT' });
  assert.throws(() => xml('<root a="1" a="2"/>'), { code: 'XML_NOT_WELL_FORMED' });
});


test('applies default XML resource limits before constructing the DOM', () => {
  const deep = '<n>'.repeat(129) + '</n>'.repeat(129);
  assert.throws(() => xml(deep), { code: 'XML_DEPTH_LIMIT' });

  const manyElements = '<root>' + '<x/>'.repeat(100000) + '</root>';
  assert.throws(() => xml(manyElements), { code: 'XML_ELEMENT_LIMIT' });

  const attrs = Array.from({ length: 257 }, (_, i) => ' a' + i + '="v"').join('');
  assert.throws(() => xml('<root' + attrs + '/>'), { code: 'XML_ATTRIBUTE_LIMIT' });

  const longAttribute = '<root a="' + 'x'.repeat(65537) + '"/>';
  assert.throws(() => xml(longAttribute), { code: 'XML_ATTRIBUTE_VALUE_LIMIT' });
});
