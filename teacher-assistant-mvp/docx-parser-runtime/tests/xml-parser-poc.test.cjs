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
    '<root>&undefined;</root>',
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
