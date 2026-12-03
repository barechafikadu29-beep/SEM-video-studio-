'use strict';

const test = require('node:test');
const { EventEmitter } = require('node:events');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const { parseDocxBuffer, waitForWorker } = require('../index.cjs');
const { normalizeMammothHtml } = require('../../docx-html-normalizer.cjs');
const { preflightDocxZip } = require('../../docx-zip-preflight.cjs');


function firstZipEntryOffsets(buffer) {
  let eocd = -1;
  for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 22 - 65535); offset--) {
    if (buffer.readUInt32LE(offset) === 0x06054b50 &&
        offset + 22 + buffer.readUInt16LE(offset + 20) === buffer.length) {
      eocd = offset;
      break;
    }
  }
  assert.notEqual(eocd, -1);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  const localOffset = buffer.readUInt32LE(centralOffset + 42);
  return { centralOffset, localOffset };
}

async function syntheticDocx(options = {}) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.folder('_rels').file('.rels', `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.folder('word').file('document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>SEM synthetic lesson plan</w:t></w:r></w:p>
    <w:p><w:r><w:t>Afaan Oromoo: barnoota</w:t></w:r></w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Activity</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>15 minutes</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr/>
  </w:body>
</w:document>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', ...options });
}

test('preflights required DOCX parts and bounded ZIP metadata', async () => {
  const buffer = await syntheticDocx();
  const summary = preflightDocxZip(buffer);
  assert.ok(summary.entryCount >= 3);
  assert.ok(summary.totalExpandedBytes > 0);
  assert.throws(() => preflightDocxZip(buffer, { maxTotalUncompressedBytes: 100 }), {
    code: 'ZIP_TOTAL_SIZE_LIMIT'
  });
  assert.throws(() => preflightDocxZip(buffer, { maxCompressionRatio: 1 }), {
    code: 'ZIP_COMPRESSION_RATIO_LIMIT'
  });

  const corrupt = Buffer.from(buffer);
  const eocd = (() => {
    for (let offset = corrupt.length - 22; offset >= 0; offset--) {
      if (corrupt.readUInt32LE(offset) === 0x06054b50) return offset;
    }
    return -1;
  })();
  const centralOffset = corrupt.readUInt32LE(eocd + 16);
  corrupt.writeUInt32LE(0, centralOffset);
  assert.throws(() => preflightDocxZip(corrupt), { code: 'INVALID_ZIP' });
});

test('rejects inconsistent local and central ZIP entry headers', async () => {
  const original = await syntheticDocx();
  const { localOffset } = firstZipEntryOffsets(original);

  const mismatchedFlags = Buffer.from(original);
  mismatchedFlags.writeUInt16LE(mismatchedFlags.readUInt16LE(localOffset + 6) ^ 0x0800, localOffset + 6);
  assert.throws(() => preflightDocxZip(mismatchedFlags), { code: 'INVALID_ZIP' });

  const mismatchedMethod = Buffer.from(original);
  mismatchedMethod.writeUInt16LE(99, localOffset + 8);
  assert.throws(() => preflightDocxZip(mismatchedMethod), { code: 'INVALID_ZIP' });

  const mismatchedName = Buffer.from(original);
  mismatchedName[localOffset + 30] ^= 1;
  assert.throws(() => preflightDocxZip(mismatchedName), { code: 'INVALID_ZIP' });

  const mismatchedCrc = Buffer.from(original);
  mismatchedCrc.writeUInt32LE(mismatchedCrc.readUInt32LE(localOffset + 14) ^ 1, localOffset + 14);
  assert.throws(() => preflightDocxZip(mismatchedCrc), { code: 'INVALID_ZIP' });
});

test('accepts valid ZIP data descriptors and rejects descriptor mismatches', async () => {
  const buffer = await syntheticDocx({ streamFiles: true });
  assert.ok(preflightDocxZip(buffer).entryCount >= 3);

  const corrupt = Buffer.from(buffer);
  const { centralOffset, localOffset } = firstZipEntryOffsets(corrupt);
  const nameLength = corrupt.readUInt16LE(localOffset + 26);
  const extraLength = corrupt.readUInt16LE(localOffset + 28);
  const compressedSize = corrupt.readUInt32LE(centralOffset + 20);
  const descriptorOffset = localOffset + 30 + nameLength + extraLength + compressedSize;
  assert.equal(corrupt.readUInt16LE(localOffset + 6) & 0x0008, 0x0008);
  const descriptorStart = corrupt.readUInt32LE(descriptorOffset) === 0x08074b50
    ? descriptorOffset + 4
    : descriptorOffset;
  corrupt.writeUInt32LE(corrupt.readUInt32LE(descriptorStart) ^ 1, descriptorStart);
  assert.throws(() => preflightDocxZip(corrupt), { code: 'INVALID_ZIP' });
});

test('rejects malformed archives, path traversal and non-DOCX ZIP files', async () => {
  assert.throws(() => preflightDocxZip(Buffer.from('not a zip')), { code: 'INVALID_ZIP' });

  const traversal = new JSZip();
  traversal.file('[Content_Types].xml', '<Types/>');
  traversal.file('_rels/.rels', '<Relationships/>');
  traversal.file('word/document.xml', '<w:document/>');
  traversal.file('../outside.txt', 'unsafe');
  const traversalBuffer = await traversal.generateAsync({ type: 'nodebuffer' });
  assert.throws(() => preflightDocxZip(traversalBuffer), { code: 'UNSAFE_ZIP_PATH' });

  const ordinaryZip = new JSZip();
  ordinaryZip.file('readme.txt', 'not a document');
  const ordinaryBuffer = await ordinaryZip.generateAsync({ type: 'nodebuffer' });
  assert.throws(() => preflightDocxZip(ordinaryBuffer), { code: 'NOT_A_DOCX' });
});

test('uses the real parse5 parser and preserves multilingual HTML structure', async () => {
  const parse5 = await import('parse5');
  const model = await normalizeMammothHtml(
    '<h1>Lesson</h1><p>Afaan Oromoo: barnoota</p><table><tr><td>የትምህርት</td></tr></table>',
    { parse: parse5.parse }
  );
  assert.equal(model.document.title, 'Lesson');
  assert.equal(model.blocks.find(block => block.kind === 'paragraph').text, 'Afaan Oromoo: barnoota');
  assert.equal(model.blocks.find(block => block.kind === 'table_cell').text, 'የትምህርት');
  assert.deepEqual(model.warnings, []);
});

test('preserves merged table cell spans for teacher review', async () => {
  const parse5 = await import('parse5');
  const model = await normalizeMammothHtml(
    '<table><tr><td colspan="2" rowspan="3">Merged Afaan Oromoo cell</td><td>Next</td></tr></table>',
    { parse: parse5.parse }
  );
  const merged = model.blocks.find(block => block.kind === 'table_cell' && block.text === 'Merged Afaan Oromoo cell');
  assert.ok(merged);
  assert.equal(merged.columnSpan, 2);
  assert.equal(merged.rowSpan, 3);
  const next = model.blocks.find(block => block.kind === 'table_cell' && block.text === 'Next');
  assert.equal(next.columnSpan, undefined);
  assert.equal(next.rowSpan, undefined);

  const bounded = await normalizeMammothHtml(
    '<table><tr><td colspan="1000" rowspan="0">Bounded</td><td colspan="1001">Invalid span</td></tr></table>',
    { parse: parse5.parse }
  );
  const boundedCell = bounded.blocks.find(block => block.kind === 'table_cell' && block.text === 'Bounded');
  assert.equal(boundedCell.columnSpan, 1000);
  assert.equal(boundedCell.rowSpan, 0);
  const invalidCell = bounded.blocks.find(block => block.kind === 'table_cell' && block.text === 'Invalid span');
  assert.equal(invalidCell.columnSpan, undefined);
});

test('preserves nested table hierarchy without flattening inner cell text', async () => {
  const parse5 = await import('parse5');
  const model = await normalizeMammothHtml(
    '<table><tbody><tr><td>Outer cell<table><tbody><tr><td>Inner cell</td></tr></tbody></table></td></tr></tbody></table>',
    { parse: parse5.parse }
  );
  const tables = model.blocks.filter(block => block.kind === 'table');
  assert.deepEqual(tables.map(block => block.tableDepth), [1, 2]);
  const outer = model.blocks.find(block => block.kind === 'table_cell' && block.text === 'Outer cell');
  const inner = model.blocks.find(block => block.kind === 'table_cell' && block.text === 'Inner cell');
  assert.equal(outer.tableDepth, 1);
  assert.equal(inner.tableDepth, 2);
});

test('parses a synthetic DOCX through Mammoth, parse5 and the worker boundary', async () => {
  const buffer = await syntheticDocx();
  const model = await parseDocxBuffer(buffer);

  assert.equal(model.schemaVersion, 1);
  assert.equal(model.source.parser, 'mammoth');
  assert.equal(model.source.parserVersion, '1.13.0');
  assert.ok(model.blocks.some(block => block.text.includes('SEM synthetic lesson plan')));
  assert.ok(model.blocks.some(block => block.text.includes('Afaan Oromoo: barnoota')));
  assert.ok(model.blocks.some(block => block.kind === 'table_cell' && block.text === '15 minutes'));
});

test('rejects invalid input and unsafe worker limits before starting a worker', async () => {
  await assert.rejects(() => parseDocxBuffer('not a buffer'), { code: 'INVALID_INPUT' });
  await assert.rejects(() => parseDocxBuffer(Buffer.alloc(0)), { code: 'INVALID_INPUT' });
  await assert.rejects(() => parseDocxBuffer(Buffer.from('docx'), { timeoutMs: 5 }), {
    code: 'INVALID_WORKER_LIMITS'
  });
  await assert.rejects(() => parseDocxBuffer(Buffer.alloc(20), { maxInputBytes: 10 }), {
    code: 'INPUT_LIMIT_EXCEEDED'
  });
});

test('times out a silent worker and requests worker termination exactly once', async () => {
  class SilentWorker extends EventEmitter {
    constructor() {
      super();
      this.terminationCount = 0;
    }
    terminate() {
      this.terminationCount += 1;
      return Promise.resolve(1);
    }
  }

  const worker = new SilentWorker();
  await assert.rejects(() => waitForWorker(worker, 100), {
    code: 'PARSER_TIMEOUT'
  });
  assert.equal(worker.terminationCount, 1);
});

test('accepts a worker result and terminates the worker after completion', async () => {
  class ResultWorker extends EventEmitter {
    constructor() {
      super();
      this.terminationCount = 0;
    }
    terminate() {
      this.terminationCount += 1;
      return Promise.resolve(0);
    }
  }

  const worker = new ResultWorker();
  const expected = { schemaVersion: 1, blocks: [] };
  setImmediate(() => worker.emit('message', { ok: true, model: expected }));
  const actual = await waitForWorker(worker, 1000);
  assert.deepEqual(actual, expected);
  assert.equal(worker.terminationCount, 1);
});

test('resolves only safe in-package OPC relationship targets in memory', () => {
  const { resolveInternalTarget, indexRelationships } = require('../../docx-opc-relationships.cjs');

  assert.equal(resolveInternalTarget('', 'word/document.xml'), 'word/document.xml');
  assert.equal(resolveInternalTarget('word/document.xml', 'header1.xml'), 'word/header1.xml');
  assert.equal(resolveInternalTarget('word/document.xml', 'media/lesson%20image.png'), 'word/media/lesson image.png');
  assert.equal(resolveInternalTarget('word/document.xml', 'footer1.xml', 'Internal'), 'word/footer1.xml');
  assert.throws(() => resolveInternalTarget('word/document.xml', 'https://example.com/header.xml'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.equal(resolveInternalTarget('word/document.xml', '../customXml/item1.xml'), 'customXml/item1.xml');
  assert.throws(() => resolveInternalTarget('word/document.xml', '../../outside.xml'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('../word/document.xml', 'header1.xml'), {
    code: 'INVALID_RELATIONSHIP_SOURCE'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', '%2e%2e/outside.xml'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', 'media%2fsecret.xml'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', '/word/header1.xml'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', 'header.xml?download=1'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', 'header.xml#fragment'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', 'bad%00name.xml'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', 'bad\\\\name.xml'), {
    code: 'UNSAFE_RELATIONSHIP_TARGET'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', 'header.xml', 'External'), {
    code: 'EXTERNAL_RELATIONSHIP'
  });
  assert.throws(() => resolveInternalTarget('word/document.xml', 'header.xml', 'Unexpected'), {
    code: 'EXTERNAL_RELATIONSHIP'
  });

  const relationships = indexRelationships([
    { id: 'rIdHeader', type: 'header', target: 'header1.xml' },
    { id: 'rIdFooter', type: 'footer', target: 'footer1.xml' }
  ]);
  assert.equal(relationships.get('rIdHeader').target, 'header1.xml');
  assert.equal(relationships.get('rIdFooter').type, 'footer');
  assert.throws(() => indexRelationships([
    { id: 'rId1', type: 'header', target: 'header1.xml' },
    { id: 'rId1', type: 'footer', target: 'footer1.xml' }
  ]), { code: 'DUPLICATE_RELATIONSHIP_ID' });
  assert.throws(() => indexRelationships([
    { id: 'rId1', type: 'header', target: 'header1.xml' },
    { id: '', type: 'footer', target: 'footer1.xml' }
  ]), { code: 'INVALID_RELATIONSHIP' });
});

test('reads only requested DOCX parts into bounded memory and verifies integrity', async () => {
  const { readDocxParts } = require('../../docx-in-memory-parts.cjs');
  const buffer = await syntheticDocx();
  const result = readDocxParts(buffer, ['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
  assert.equal(result.partCount, 3);
  assert.ok(result.totalBytes > 0);
  assert.match(result.parts.get('word/document.xml').toString('utf8'), /SEM synthetic lesson plan/);
  assert.throws(() => readDocxParts(buffer, ['word/missing.xml']), { code: 'MISSING_DOCX_PART' });
  assert.throws(() => readDocxParts(buffer, ['../outside.xml']), { code: 'INVALID_DOCX_PART_NAME' });
  assert.throws(() => readDocxParts(buffer, ['word/bad' + String.fromCharCode(0) + 'name.xml']), { code: 'INVALID_DOCX_PART_NAME' });
  assert.throws(() => readDocxParts(buffer, ['word/document.xml', 'word/document.xml']), {
    code: 'DUPLICATE_DOCX_PART_REQUEST'
  });
  assert.throws(() => readDocxParts(buffer, ['word/document.xml'], { maxPartBytes: 8 }), {
    code: 'DOCX_PART_SIZE_LIMIT'
  });
  assert.throws(() => readDocxParts(buffer, ['[Content_Types].xml', '_rels/.rels'], { maxTotalBytes: 8 }), {
    code: 'DOCX_PART_TOTAL_LIMIT'
  });
});

test('rejects corrupted compressed DOCX part data by CRC', async () => {
  const { readDocxParts } = require('../../docx-in-memory-parts.cjs');
  const buffer = await syntheticDocx();
  const { centralOffset, localOffset } = firstZipEntryOffsets(buffer);
  const corrupt = Buffer.from(buffer);
  corrupt.writeUInt32LE(corrupt.readUInt32LE(centralOffset + 16) ^ 1, centralOffset + 16);
  corrupt.writeUInt32LE(corrupt.readUInt32LE(localOffset + 14) ^ 1, localOffset + 14);
  assert.throws(() => readDocxParts(corrupt, ['[Content_Types].xml']), {
    code: 'DOCX_PART_CRC_MISMATCH'
  });
});
