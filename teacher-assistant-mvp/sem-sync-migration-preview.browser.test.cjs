'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { chromium } = require('playwright');

const modulePath = path.join(__dirname, '../test-online/SEM-Studio-Online/sync-migration-preview.cjs');
const source = fs.readFileSync(modulePath, 'utf8');
const bundle = esbuild.buildSync({
  stdin: { contents: source, sourcefile: 'sync-migration-preview.cjs', resolveDir: path.dirname(modulePath) },
  bundle: true,
  platform: 'browser',
  format: 'iife',
  globalName: 'SEMPreview',
  write: false
}).outputFiles[0].text;

test('real Chromium preview does not access browser storage or network globals', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html><head><title>SEM preview safety test</title></head><body></body></html>');
    await page.addScriptTag({ content: bundle });

    const result = await page.evaluate(() => {
      const guard = {
        localStorageReads: 0,
        indexedDBReads: 0,
        storageMethodCalls: [],
        networkCalls: 0
      };
      const localSentinel = {
        'semStudioV1': JSON.stringify({
          episodes: [{ id: 'SEM001', title: 'Local episode', category: 'Education',
            language: 'English', format: '9:16', status: 'Draft',
            body: 'Local draft', created: '2026-12-06' }],
          plans: [], media: []
        }),
        'semStudioV1:owner': 'unverified-owner-claim'
      };
      const fakeStorage = {
        getItem(key) {
          guard.storageMethodCalls.push('localStorage.getItem');
          return Object.prototype.hasOwnProperty.call(localSentinel, key) ? localSentinel[key] : null;
        },
        setItem(key, value) {
          guard.storageMethodCalls.push('localStorage.setItem');
          localSentinel[key] = String(value);
        },
        removeItem(key) {
          guard.storageMethodCalls.push('localStorage.removeItem');
          delete localSentinel[key];
        },
        clear() {
          guard.storageMethodCalls.push('localStorage.clear');
          for (const key of Object.keys(localSentinel)) delete localSentinel[key];
        }
      };
      const indexedDbSentinel = { databaseName: 'sentinel', rows: [{ id: 'keep', value: 'unchanged' }] };
      const fakeIndexedDB = {
        open() {
          guard.storageMethodCalls.push('indexedDB.open');
          return {};
        },
        deleteDatabase() {
          guard.storageMethodCalls.push('indexedDB.deleteDatabase');
          return {};
        }
      };
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { guard.localStorageReads += 1; return fakeStorage; }
      });
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get() { guard.indexedDBReads += 1; return fakeIndexedDB; }
      });
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        value() { guard.networkCalls += 1; return Promise.reject(new Error('network access blocked in test')); }
      });
      Object.defineProperty(window, 'XMLHttpRequest', {
        configurable: true,
        value: function () { guard.networkCalls += 1; throw new Error('network access blocked in test'); }
      });

      const report = window.SEMPreview.previewWorkspaceMigration({
        storageEntries: [
          { key: 'semStudioV1', value: localSentinel.semStudioV1 },
          { key: 'semStudioV1:owner', value: localSentinel['semStudioV1:owner'] }
        ],
        activeAccountId: 'account-A',
        policyVersion: 'browser-test-1'
      });
      return {
        report,
        guard,
        localSentinel,
        indexedDbSentinel
      };
    });

    assert.equal(result.report.previewOnly, true);
    assert.equal(result.report.migrationReadiness, 'review_required');
    assert.deepEqual(result.guard, {
      localStorageReads: 0,
      indexedDBReads: 0,
      storageMethodCalls: [],
      networkCalls: 0
    });
    assert.deepEqual(result.localSentinel, {
      'semStudioV1': JSON.stringify({
        episodes: [{ id: 'SEM001', title: 'Local episode', category: 'Education',
          language: 'English', format: '9:16', status: 'Draft',
          body: 'Local draft', created: '2026-12-06' }],
        plans: [], media: []
      }),
      'semStudioV1:owner': 'unverified-owner-claim'
    });
    assert.deepEqual(result.indexedDbSentinel, {
      databaseName: 'sentinel',
      rows: [{ id: 'keep', value: 'unchanged' }]
    });
  } finally {
    await browser.close();
  }
});
