'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const { preflightDocxZip } = require('../../docx-zip-preflight.cjs');
const { guardXmlResources } = require('../xml-resource-guard.cjs');
const { parseXmlPart } = require('../xml-parser-poc.cjs');

const OPC_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT_TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';

function seeded(seed) {
  let state = seed >>> 0;
  return function random(max) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return max ? state % max : state;
  };
}

function assertClassifiedXmlFailure(error) {
  assert.ok(error && typeof error.code === 'string' && error.code.startsWith('XML_'),
    'XML parser failures must have a stable XML_* error code');
}

async function validDocxZip() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml',
    '<Types xmlns="' + CONTENT_TYPES_NS + '"><Default Extension="xml" ContentType="application/xml"/></Types>');
  zip.file('_rels/.rels',
    '<Relationships xmlns="' + OPC_REL_NS + '"><Relationship Id="r1" Type="type" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', '<w:document xmlns:w="urn:word"><w:body/></w:document>');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

test('deterministic XML mutation corpus never leaks unclassified parser errors', () => {
  const random = seeded(0x53454d);
  const base = '<root><child a="value">Lesson text</child><child>more</child></root>';
  const alphabet = '<>/!?&;=:" abcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 250; i++) {
    const index = random(base.length);
    const char = alphabet[random(alphabet.length)];
    const mutated = base.slice(0, index) + char + base.slice(index + 1);
    try {
      guardXmlResources(mutated);
    } catch (error) {
      assertClassifiedXmlFailure(error);
    }
    try {
      parseXmlPart(Buffer.from(mutated, 'utf8'));
    } catch (error) {
      assertClassifiedXmlFailure(error);
    }
  }
});

test('deterministic XML structural adversaries remain bounded and fail closed', () => {
  const deep = '<n>'.repeat(129) + '</n>'.repeat(129);
  assert.throws(() => guardXmlResources(deep), { code: 'XML_DEPTH_LIMIT' });

  const attributes = Array.from({ length: 257 }, (_, i) => ' a' + i + '="v"').join('');
  assert.throws(() => guardXmlResources('<root' + attributes + '/>'), {
    code: 'XML_ATTRIBUTE_LIMIT'
  });

  for (const payload of [
    '<!DOCTYPE root SYSTEM "file:///etc/passwd"><root/>',
    '<root>&customEntity;</root>',
    '<root>&#x110000;</root>',
    '<root><a></root>',
    '<root><!-- <!DOCTYPE hidden> --></root>',
    '<root><![CDATA[ &customEntity; ]]></root>'
  ]) {
    assert.throws(() => parseXmlPart(Buffer.from(payload, 'utf8')), error => {
      assertClassifiedXmlFailure(error);
      return true;
    });
  }
});

test('deterministic ZIP byte mutations never leak unclassified exceptions', async () => {
  const valid = await validDocxZip();
  const random = seeded(0x5a4950);
  for (let i = 0; i < 150; i++) {
    const mutated = Buffer.from(valid);
    const index = random(mutated.length);
    mutated[index] ^= (random(255) + 1);
    try {
      const result = preflightDocxZip(mutated);
      assert.ok(Array.isArray(result.entries));
      assert.ok(Number.isSafeInteger(result.entryCount));
    } catch (error) {
      assert.ok(error && typeof error.code === 'string',
        'ZIP preflight failures must have a stable error code');
    }
  }
});

test('truncated and random ZIP inputs are rejected with classified errors', () => {
  const random = seeded(0x5a4950);
  for (let i = 0; i < 80; i++) {
    const length = random(300);
    const bytes = Buffer.alloc(length);
    for (let j = 0; j < length; j++) bytes[j] = random(256);
    assert.throws(() => preflightDocxZip(bytes), error =>
      error && typeof error.code === 'string'
    );
  }
});
