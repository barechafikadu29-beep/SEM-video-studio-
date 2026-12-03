'use strict';

// Worker isolation is a resource boundary, not an OS-level security sandbox.
// Run this worker inside a restricted container/service before accepting public uploads.
const { parentPort, workerData } = require('node:worker_threads');
const mammoth = require('mammoth');
const { createDocxAdapter } = require('../docx-parser-adapter.cjs');
const { normalizeMammothHtml } = require('../docx-html-normalizer.cjs');
const { preflightDocxZip } = require('../docx-zip-preflight.cjs');

(async () => {
  preflightDocxZip(Buffer.from(workerData));
  const parse5 = await import('parse5');
  const htmlToNormalizedModel = html => normalizeMammothHtml(html, { parse: parse5.parse });
  const adapter = createDocxAdapter({
    mammoth,
    htmlToNormalizedModel,
    parserVersion: '1.13.0'
  });
  const model = await adapter.parseBuffer(Buffer.from(workerData));
  parentPort.postMessage({ ok: true, model });
})().catch(error => {
  parentPort.postMessage({
    ok: false,
    code: error && typeof error.code === 'string' ? error.code : 'DOCX_CONVERSION_FAILED',
    message: error && typeof error.message === 'string'
      ? error.message.slice(0, 300)
      : 'DOCX parsing failed.'
  });
});
