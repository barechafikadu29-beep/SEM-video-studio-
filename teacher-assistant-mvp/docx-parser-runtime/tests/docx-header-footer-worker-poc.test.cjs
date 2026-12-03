'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  parseDocxHeaderFooterBufferInWorker,
  DEFAULT_LIMITS
} = require('../docx-header-footer-worker-runner-poc.cjs');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P = 'http://schemas.openxmlformats.org/package/2006/relationships';
const BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

function bodyModel() {
  return {
    schemaVersion: 1,
    source: { format: 'docx', parser: 'Mammoth', parserVersion: '1.13.0' },
    document: { title: 'Sample lesson' },
    blocks: [{ id: 'body-0', kind: 'paragraph', text: 'Body content', order: 0 }]
  };
}

async function archive(target = 'header1.xml', mode = '') {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file('_rels/.rels', '<Relationships xmlns="' + P + '"/>');
  zip.file('word/document.xml',
    '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '"><w:body>' +
    '<w:sectPr><w:headerReference r:id="rH"/></w:sectPr></w:body></w:document>');
  zip.file('word/_rels/document.xml.rels',
    '<Relationships xmlns="' + P + '"><Relationship Id="rH" Type="' + BASE +
    'header" Target="' + target + '"' + (mode ? ' TargetMode="' + mode + '"' : '') +
    '/></Relationships>');
  zip.file('word/header1.xml',
    '<w:hdr xmlns:w="' + W + '"><w:p><w:r><w:t>Worker isolated</w:t></w:r></w:p></w:hdr>');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

test('parses and merges DOCX header/footer content inside a bounded worker', async () => {
  const result = await parseDocxHeaderFooterBufferInWorker(await archive(), bodyModel());
  assert.equal(result.sectionCount, 1);
  assert.equal(result.uniqueHeaderFooterPartCount, 1);
  assert.ok(result.normalizedModel.blocks.some(block => block.text === 'Worker isolated'));
  assert.equal(result.normalizedModel.blocks[1].kind, 'header');
  assert.ok(result.loadedHeaderFooterBytes > 0);
  assert.deepEqual(DEFAULT_LIMITS, {
    maxInputBytes: 10 * 1024 * 1024,
    timeoutMs: 10000,
    maxOldGenerationSizeMb: 96,
    maxYoungGenerationSizeMb: 24,
    maxPartBytes: 20 * 1024 * 1024,
    maxTotalBytes: 50 * 1024 * 1024,
    maxXmlBytes: 2 * 1024 * 1024
  });
});


function libreOfficeFixture() {
  const buffer = fs.readFileSync(path.join(__dirname, 'fixtures', 'libreoffice-two-section.docx'));
  assert.equal(buffer.length, 6503);
  assert.equal(
    crypto.createHash('sha256').update(buffer).digest('hex'),
    '208fc9ba2ca2e203af1ea35c524284d664ee6ac32d2fc43a2976ab3f4446d0cf'
  );
  return buffer;
}

test('parses a genuine LibreOffice-generated two-section multilingual DOCX fixture', async () => {
  const fixture = libreOfficeFixture();
  const diagnosticZip = await JSZip.loadAsync(fixture);
  const diagnosticDocument = await diagnosticZip.file('word/document.xml').async('string');
  const sectionParagraphProperties = Array.from(
    diagnosticDocument.matchAll(/<w:pPr\\b[\\s\\S]*?<\\/w:pPr>/g),
    match => match[0]
  ).filter(value => value.includes('<w:sectPr'));
  console.log('DOCX_SECTION_PPR_DIAGNOSTIC', JSON.stringify(sectionParagraphProperties));
  const result = await parseDocxHeaderFooterBufferInWorker(fixture, bodyModel());
  assert.equal(result.sectionCount, 2);
  assert.equal(result.uniqueHeaderFooterPartCount, 8);
  assert.ok(result.loadedHeaderFooterBytes > 0);
  const merged = JSON.stringify(result.normalizedModel);
  for (const expected of [
    'SEM DEFAULT HEADER',
    'Afaan Oromoo',
    'Teacher: Berecha',
    'Subject: Science',
    'SEM DEFAULT FOOTER',
    'SECTION TWO DEFAULT HEADER',
    'SECTION TWO FIRST HEADER',
    'SECTION TWO DEFAULT FOOTER'
  ]) {
    assert.ok(merged.includes(expected), 'expected extracted content: ' + expected);
  }
});

test('propagates unsafe package errors from the isolated worker', async () => {
  await assert.rejects(
    parseDocxHeaderFooterBufferInWorker(
      await archive('https://example.invalid/header.xml', 'External'),
      bodyModel()
    ),
    { code: 'EXTERNAL_RELATIONSHIP' }
  );
});

test('rejects invalid inputs and unsafe worker limit settings before spawning', async () => {
  await assert.rejects(parseDocxHeaderFooterBufferInWorker('not a buffer', bodyModel()), {
    code: 'INVALID_INPUT'
  });
  await assert.rejects(parseDocxHeaderFooterBufferInWorker(Buffer.from('x'), null), {
    code: 'INVALID_BODY_MODEL'
  });
  await assert.rejects(parseDocxHeaderFooterBufferInWorker(Buffer.from('x'), bodyModel(), {
    maxInputBytes: 0
  }), { code: 'INVALID_WORKER_LIMITS' });
  await assert.rejects(parseDocxHeaderFooterBufferInWorker(await archive(), bodyModel(), {
    maxInputBytes: 5
  }), { code: 'INPUT_LIMIT_EXCEEDED' });
});


test('enforces XML part byte limits inside the isolated worker', async () => {
  await assert.rejects(
    parseDocxHeaderFooterBufferInWorker(await archive(), bodyModel(), {
      maxXmlBytes: 10
    }),
    { code: 'XML_SIZE_LIMIT' }
  );
});

test('rejects unsafe heap and stack budget values before spawning', async () => {
  await assert.rejects(
    parseDocxHeaderFooterBufferInWorker(await archive(), bodyModel(), {
      maxOldGenerationSizeMb: 16
    }),
    { code: 'INVALID_WORKER_LIMITS' }
  );
});
