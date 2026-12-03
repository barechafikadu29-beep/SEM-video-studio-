'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const { preflightDocxZip } = require('../../docx-zip-preflight.cjs');
const { guardXmlResources } = require('../xml-resource-guard.cjs');
const { parseXmlPart } = require('../xml-parser-poc.cjs');
const { resolveInternalTarget, indexRelationships } = require('../../docx-opc-relationships.cjs');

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
  
  ]) {
    assert.throws(() => parseXmlPart(Buffer.from(payload, 'utf8')), error => {
      assertClassifiedXmlFailure(error);
      return true;
    });
  }
});

test('XML mutation smoke corpus permits declaration-like literals in comments and CDATA', () => {
  const samples = [
    '<root><!-- <!DOCTYPE hidden> --></root>',
    '<root><![CDATA[ &customEntity; <!DOCTYPE hidden> ]]></root>'
  ];
  for (const payload of samples) {
    assert.doesNotThrow(() => parseXmlPart(Buffer.from(payload, 'utf8')));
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


test('deterministic OPC target mutations never escape the package or leak unclassified errors', () => {
  const random = seeded(0x4f5043);
  const segments = [
    'safe.xml', 'customXml', '.', '..', '%2e%2e', '%2f', '%5c',
    '%252e%252e', 'a%20b.xml', '%00', 'x:y', '?query', '#bookmark',
    'https:', '//host', '', 'nested'
  ];
  for (let i = 0; i < 300; i++) {
    const count = 1 + random(4);
    const target = Array.from({ length: count }, () => segments[random(segments.length)]).join('/');
    try {
      const resolved = resolveInternalTarget('word/document.xml', target);
      assert.ok(typeof resolved === 'string' && resolved.length > 0);
      assert.ok(!resolved.startsWith('/'));
      assert.ok(!resolved.includes('\\'));
      assert.ok(!resolved.includes('%'));
      assert.ok(!resolved.split('/').includes('..'));
    } catch (error) {
      assert.ok(error && typeof error.code === 'string',
        'OPC target resolution failures must have a stable error code');
    }
  }
});

test('relationship ID indexing rejects malformed and duplicate generated records', () => {
  const random = seeded(0x52454c);
  for (let i = 0; i < 100; i++) {
    const records = Array.from({ length: 1 + random(6) }, (_, j) => ({
      id: 'r' + random(4),
      type: 'type/' + j,
      target: 'part' + j + '.xml'
    }));
    try {
      const index = indexRelationships(records);
      assert.equal(index.size, records.length);
      assert.equal(new Set(index.keys()).size, index.size);
    } catch (error) {
      assert.ok(error && typeof error.code === 'string',
        'Relationship index failures must have a stable error code');
    }
  }
});
