'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const modulePath = path.join(__dirname, '../test-online/SEM-Studio-Online/sync-migration-capture.cjs');
const bundle = esbuild.buildSync({
  stdin: { contents: fs.readFileSync(modulePath, 'utf8'), sourcefile: 'sync-migration-capture.cjs' },
  bundle: true, platform: 'browser', format: 'iife', globalName: 'SEMCapture', write: false
}).outputFiles[0].text;

test('Chromium capture reads only SEM localStorage keys and never writes or opens other stores', async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<!doctype html><html><head><title>SEM capture guard</title></head><body></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + address.port);
    await page.evaluate(() => {
      localStorage.setItem('semStudioV1:owner', 'unverified');
      localStorage.setItem('semStudioV1', '{malformed raw source');
      localStorage.setItem('semStudioV1:legacyArchive:account-A', '{"archive":true}');
      localStorage.setItem('unrelated', 'do-not-read');
    });
    await page.addScriptTag({ content: bundle });
    const result = await page.evaluate(() => {
      const originalGet = Storage.prototype.getItem;
      const originalSet = Storage.prototype.setItem;
      const originalRemove = Storage.prototype.removeItem;
      const originalClear = Storage.prototype.clear;
      const calls = { reads: [], writes: 0 };
      Storage.prototype.getItem = function (key) {
        calls.reads.push(key);
        return originalGet.call(this, key);
      };
      Storage.prototype.setItem = function (...args) { calls.writes++; return originalSet.apply(this, args); };
      Storage.prototype.removeItem = function (...args) { calls.writes++; return originalRemove.apply(this, args); };
      Storage.prototype.clear = function (...args) { calls.writes++; return originalClear.apply(this, args); };
      const snapshot = window.SEMCapture.captureSemStorage(window.localStorage);
      const after = {
        global: originalGet.call(localStorage, 'semStudioV1'),
        owner: originalGet.call(localStorage, 'semStudioV1:owner'),
        archive: originalGet.call(localStorage, 'semStudioV1:legacyArchive:account-A'),
        unrelated: originalGet.call(localStorage, 'unrelated')
      };
      return { snapshot, calls, after };
    });
    assert.deepEqual(result.snapshot.entries.map(x => x.key), [
      'semStudioV1', 'semStudioV1:legacyArchive:account-A', 'semStudioV1:owner'
    ]);
    assert.equal(result.snapshot.entries[0].value, '{malformed raw source');
    assert.deepEqual(result.calls.reads, [
      'semStudioV1', 'semStudioV1:legacyArchive:account-A', 'semStudioV1:owner',
      'semStudioV1', 'semStudioV1:legacyArchive:account-A', 'semStudioV1:owner'
    ]);
    assert.equal(result.calls.writes, 0);
    assert.equal(result.after.global, '{malformed raw source');
    assert.equal(result.after.unrelated, 'do-not-read');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
