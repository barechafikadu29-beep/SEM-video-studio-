'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const JSZip = require('jszip');

async function syntheticDocx() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>SEM container smoke test</w:t></w:r></w:p>
    <w:p><w:r><w:t>Afaan Oromoo: barnoota</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

(async () => {
  const buffer = await syntheticDocx();
  const args = [
    'run', '--rm', '-i',
    '--network', 'none',
    '--read-only',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--memory', '256m',
    '--cpus', '1',
    '--pids-limit', '32',
    '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m',
    'sem-docx-parser:ci'
  ];

  const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] });
  const stdout = [];
  const stderr = [];
  child.stdout.on('data', chunk => stdout.push(chunk));
  child.stderr.on('data', chunk => stderr.push(chunk));
  const timeout = setTimeout(() => child.kill('SIGKILL'), 30000);
  child.stdin.end(buffer);

  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  clearTimeout(timeout);

  const output = Buffer.concat(stdout).toString('utf8');
  const errors = Buffer.concat(stderr).toString('utf8');
  assert.equal(exitCode, 0, 'Restricted container failed: ' + errors.slice(0, 1000));
  const model = JSON.parse(output);
  assert.equal(model.schemaVersion, 1);
  assert.equal(model.source.parser, 'mammoth');
  assert.ok(model.blocks.some(block => block.text.includes('SEM container smoke test')));
  assert.ok(model.blocks.some(block => block.text.includes('Afaan Oromoo: barnoota')));
  process.stdout.write('Restricted no-network DOCX container smoke test passed.\n');
})().catch(error => {
  process.stderr.write(String(error && error.stack || error) + '\n');
  process.exitCode = 1;
});
