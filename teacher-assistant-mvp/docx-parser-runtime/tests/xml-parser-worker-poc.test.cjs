'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseXmlPartBufferInWorker,
  DEFAULT_WORKER_LIMITS
} = require('../xml-parser-worker-runner-poc.cjs');

test('parses multilingual XML in an isolated worker and returns a small summary', async () => {
  const input = Buffer.from(
    '<w:document xmlns:w="urn:word"><w:body><w:p>Afaan Oromoo አማርኛ</w:p></w:body></w:document>',
    'utf8'
  );
  const result = await parseXmlPartBufferInWorker(input);
  assert.equal(result.rootName, 'w:document');
  assert.equal(result.localName, 'document');
  assert.equal(result.namespaceURI, 'urn:word');
  assert.ok(result.textContent.includes('Afaan Oromoo አማርኛ'));
  assert.deepEqual(DEFAULT_WORKER_LIMITS, {
    timeoutMs: 5000,
    maxOldGenerationSizeMb: 64,
    maxYoungGenerationSizeMb: 16
  });
});

test('propagates XML security failures from the isolated worker', async () => {
  await assert.rejects(
    parseXmlPartBufferInWorker(Buffer.from('<!DOCTYPE root><root/>')),
    { code: 'XML_DOCTYPE_FORBIDDEN' }
  );
  await assert.rejects(
    parseXmlPartBufferInWorker(Buffer.from('<root><a></root>')),
    { code: 'XML_NOT_WELL_FORMED' }
  );
  const deep = '<n>'.repeat(129) + '</n>'.repeat(129);
  await assert.rejects(
    parseXmlPartBufferInWorker(Buffer.from(deep)),
    { code: 'XML_DEPTH_LIMIT' }
  );
});

test('rejects invalid XML input and worker limit settings before spawning', async () => {
  await assert.rejects(parseXmlPartBufferInWorker('not a buffer'), {
    code: 'INVALID_XML_INPUT'
  });
  await assert.rejects(
    parseXmlPartBufferInWorker(Buffer.from('<root/>'), { maxXmlBytes: 3 }),
    { code: 'XML_SIZE_LIMIT' }
  );
  await assert.rejects(
    parseXmlPartBufferInWorker(Buffer.from('<root/>'), { timeoutMs: 50 }),
    { code: 'INVALID_WORKER_LIMITS' }
  );
});


test('isolated worker decodes UTF-16 multilingual XML correctly', async () => {
  const source = '<?xml version="1.0" encoding="UTF-16"?><w:document xmlns:w="urn:word">አማርኛ Afaan Oromoo</w:document>';
  const littleEndian = Buffer.from(source, 'utf16le');
  const input = Buffer.concat([Buffer.from([0xff, 0xfe]), littleEndian]);
  const result = await parseXmlPartBufferInWorker(input);
  assert.equal(result.namespaceURI, 'urn:word');
  assert.equal(result.textContent, 'አማርኛ Afaan Oromoo');
});

test('isolated worker enforces the default XML byte cap before spawning', async () => {
  const input = Buffer.alloc(2 * 1024 * 1024 + 1, 0x20);
  await assert.rejects(parseXmlPartBufferInWorker(input), {
    code: 'XML_SIZE_LIMIT'
  });
});
