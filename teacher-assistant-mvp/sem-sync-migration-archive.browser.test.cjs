'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const modulePath = path.join(__dirname, '../test-online/SEM-Studio-Online/sync-migration-archive.cjs');
const bundle = esbuild.buildSync({
  stdin: { contents: fs.readFileSync(modulePath, 'utf8'), sourcefile: 'sync-migration-archive.cjs' },
  bundle: true,
  platform: 'browser',
  format: 'iife',
  globalName: 'SEMArchive',
  write: false
}).outputFiles[0].text;

test('Chromium verifies copy-only archive behavior against synthetic localStorage', async () => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<!doctype html><html><head><title>SEM archive guard</title></head><body></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + address.port);
    await page.addScriptTag({ content: bundle });
    const results = await page.evaluate(() => {
      const sourceKey = 'semStudioV1';
      const archiveKey = 'semStudioV1:legacyArchive:browser-A';
      const raw = '{malformed raw legacy bytes  ';
      const originalGet = Storage.prototype.getItem;
      const originalSet = Storage.prototype.setItem;
      const originalRemove = Storage.prototype.removeItem;
      let removeCalls = 0;
      Storage.prototype.removeItem = function (...args) {
        removeCalls++;
        return originalRemove.apply(this, args);
      };

      originalSet.call(localStorage, sourceKey, raw);
      const copied = window.SEMArchive.prepareLegacyArchive(localStorage, { archiveKey });
      const copyValues = {
        source: originalGet.call(localStorage, sourceKey),
        archive: originalGet.call(localStorage, archiveKey),
        removeCalls
      };

      originalSet.call(localStorage, 'semStudioV1:legacyArchive:conflict-A', 'older-copy');
      const conflict = window.SEMArchive.prepareLegacyArchive(localStorage, {
        archiveKey: 'semStudioV1:legacyArchive:conflict-A'
      });

      const quotaKey = 'semStudioV1:legacyArchive:quota-A';
      const beforeQuotaSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === quotaKey) throw new DOMException('storage full', 'QuotaExceededError');
        return beforeQuotaSet.call(this, key, value);
      };
      const quota = window.SEMArchive.prepareLegacyArchive(localStorage, { archiveKey: quotaKey });
      Storage.prototype.setItem = beforeQuotaSet;

      const mismatchKey = 'semStudioV1:legacyArchive:mismatch-A';
      const beforeMismatchGet = Storage.prototype.getItem;
      let mismatchReads = 0;
      Storage.prototype.getItem = function (key) {
        if (key === mismatchKey && ++mismatchReads === 2) return 'truncated';
        return beforeMismatchGet.call(this, key);
      };
      const mismatch = window.SEMArchive.prepareLegacyArchive(localStorage, { archiveKey: mismatchKey });
      Storage.prototype.getItem = beforeMismatchGet;

      Storage.prototype.removeItem = originalRemove;
      return {
        copied,
        copyValues,
        conflict,
        conflictValue: originalGet.call(localStorage, 'semStudioV1:legacyArchive:conflict-A'),
        quota,
        quotaSource: originalGet.call(localStorage, sourceKey),
        quotaArchive: originalGet.call(localStorage, quotaKey),
        mismatch,
        mismatchSource: originalGet.call(localStorage, sourceKey),
        mismatchStoredArchive: originalGet.call(localStorage, mismatchKey),
        removeCalls
      };
    });

    assert.equal(results.copied.status, 'archive_copy_verified');
    assert.equal(results.copyValues.source, '{malformed raw legacy bytes  ');
    assert.equal(results.copyValues.archive, '{malformed raw legacy bytes  ');
    assert.equal(results.conflict.status, 'archive_conflict');
    assert.equal(results.conflictValue, 'older-copy');
    assert.equal(results.quota.status, 'archive_write_failed');
    assert.equal(results.quotaSource, '{malformed raw legacy bytes  ');
    assert.equal(results.quotaArchive, null);
    assert.equal(results.mismatch.status, 'archive_verification_failed');
    assert.equal(results.mismatchSource, '{malformed raw legacy bytes  ');
    assert.equal(results.mismatchStoredArchive, '{malformed raw legacy bytes  ');
    assert.equal(results.removeCalls, 0);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
