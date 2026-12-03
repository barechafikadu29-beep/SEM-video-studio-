'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const { parseDocxBuffer } = require('../index.cjs');
const { normalizeMammothHtml } = require('../../docx-html-normalizer.cjs');

async function syntheticDocx() {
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
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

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
