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
    '<!DOCTYPE root [<!ENTITY % p SYSTEM "file:///etc/passwd">%p;]><root/>'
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
    { code: 'XML_INVALID_ENCODING' }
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


function encodeUtf16LeWithBom(source) {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(source, 'utf16le')]);
}

function encodeUtf16BeWithBom(source) {
  const littleEndian = Buffer.from(source, 'utf16le');
  const bigEndian = Buffer.from(littleEndian);
  for (let i = 0; i < bigEndian.length; i += 2) {
    bigEndian[i] = littleEndian[i + 1];
    bigEndian[i + 1] = littleEndian[i];
  }
  return Buffer.concat([Buffer.from([0xfe, 0xff]), bigEndian]);
}

test('accepts OPC UTF-8 and UTF-16 XML encodings with matching declarations', () => {
  const utf8 = Buffer.from('<?xml version="1.0" encoding="UTF-8"?><root>hello</root>', 'utf8');
  const utf16le = encodeUtf16LeWithBom('<?xml version="1.0" encoding="UTF-16"?><root>Afaan Oromoo</root>');
  const utf16be = encodeUtf16BeWithBom('<?xml version="1.0" encoding="UTF-16"?><root>አማርኛ</root>');
  assert.equal(parseXmlPart(utf8).documentElement.textContent, 'hello');
  assert.equal(parseXmlPart(utf16le).documentElement.textContent, 'Afaan Oromoo');
  assert.equal(parseXmlPart(utf16be).documentElement.textContent, 'አማርኛ');
});

test('rejects unsupported XML encodings, missing UTF-16 BOMs and declaration mismatches', () => {
  assert.throws(
    () => parseXmlPart(Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><root/>')),
    { code: 'XML_UNSUPPORTED_ENCODING' }
  );
  assert.throws(
    () => parseXmlPart(Buffer.from('<?xml version="1.0" encoding="UTF-16"?><root/>')),
    { code: 'XML_ENCODING_MISMATCH' }
  );
  assert.throws(
    () => parseXmlPart(Buffer.from([0x3c, 0x00, 0x3f, 0x00, 0x78, 0x00, 0x6d, 0x00])),
    { code: 'XML_INVALID_ENCODING' }
  );
  assert.throws(
    () => parseXmlPart(encodeUtf16LeWithBom('<?xml version="1.0" encoding="UTF-8"?><root/>')),
    { code: 'XML_ENCODING_MISMATCH' }
  );
  assert.throws(
    () => parseXmlPart(encodeUtf16LeWithBom('<?xml version="1.0" encoding="UTF-16LE"?><root/>')),
    { code: 'XML_UNSUPPORTED_ENCODING' }
  );
});

test('accepts XML 1.0 and rejects unsupported XML 1.1 declarations', () => {
  assert.equal(
    xml('<?xml version="1.0"?><root>supported</root>').documentElement.textContent,
    'supported'
  );
  assert.throws(
    () => xml('<?xml version="1.1"?><root>not supported</root>'),
    { code: 'XML_UNSUPPORTED_VERSION' }
  );
  assert.equal(
    xml('<root>declaration omitted</root>').documentElement.textContent,
    'declaration omitted'
  );
});

test('allows DOCTYPE-like tokens and entity-like text inside comments and CDATA', () => {
  const document = xml('<root><!-- <!DOCTYPE decoy> &custom; --><![CDATA[ <!DOCTYPE sample> &custom; ]]></root>');
  assert.match(document.documentElement.textContent, /<!DOCTYPE sample>/);
  assert.match(document.documentElement.textContent, /&custom;/);
});

test('does not treat processing-instruction content as entity references', () => {
  const document = xml('<?sem note="&custom; <!DOCTYPE decoy>"?><root>ok</root>');
  assert.equal(document.documentElement.textContent, 'ok');
});

test('validates entity references in quoted attributes and normal text', () => {
  const document = xml('<root label="A &amp; B">&#65; &lt; lesson</root>');
  assert.equal(document.documentElement.getAttribute('label'), 'A & B');
  assert.equal(document.documentElement.textContent, 'A < lesson');
});

test('rejects custom entities in quoted attribute values before DOM parsing', () => {
  assert.throws(
    () => xml('<root label="&customEntity;"/>'),
    { code: 'XML_ENTITY_FORBIDDEN' }
  );
});

test('rejects malformed entity references through strict XML parsing', () => {
  for (const payload of ['<root>&custom</root>', '<root>&#xZZ;</root>', '<root a="&amp"></root>']) {
    assert.throws(() => xml(payload), error =>
      error && typeof error.code === 'string' && error.code.startsWith('XML_')
    );
  }
});
