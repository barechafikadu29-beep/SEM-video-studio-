'use strict';

// Container entry point: one DOCX arrives on stdin; only the normalized JSON
// model is written to stdout. No upload is written to disk.
const { parseDocxBuffer, DEFAULTS } = require('./index.cjs');

const chunks = [];
let totalBytes = 0;
let finished = false;

function fail(code, message) {
  if (finished) return;
  finished = true;
  process.stderr.write(JSON.stringify({ error: { code, message } }) + '\n');
  process.exitCode = 1;
}

process.stdin.on('data', chunk => {
  if (finished) return;
  totalBytes += chunk.length;
  if (totalBytes > DEFAULTS.maxInputBytes) {
    process.stdin.pause();
    fail('INPUT_LIMIT_EXCEEDED', 'DOCX input exceeds the 10 MiB container limit.');
    return;
  }
  chunks.push(chunk);
});

process.stdin.on('error', () => fail('INPUT_READ_FAILED', 'Could not read DOCX input.'));
process.stdin.on('end', async () => {
  if (finished) return;
  if (totalBytes === 0) {
    fail('INVALID_INPUT', 'No DOCX bytes were received.');
    return;
  }
  try {
    const model = await parseDocxBuffer(Buffer.concat(chunks, totalBytes));
    finished = true;
    process.stdout.write(JSON.stringify(model) + '\n');
  } catch (error) {
    fail(
      error && typeof error.code === 'string' ? error.code : 'DOCX_CONVERSION_FAILED',
      error && typeof error.message === 'string' ? error.message.slice(0, 300) : 'DOCX parsing failed.'
    );
  }
});
