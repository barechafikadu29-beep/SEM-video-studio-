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

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}
function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
  });
}

test('real Chromium preview does not read or mutate browser storage', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto('about:blank');
    await page.evaluate(async () => {
      localStorage.setItem('semStudioV1', JSON.stringify({
        episodes: [{ id: 'SEM001', title: 'Local episode', category: 'Education', language: 'English', format: '9:16', status: 'Draft', body: 'Local draft', created: '2026-12-06' }],
        plans: [], media: []
      }));
      localStorage.setItem('semStudioV1:owner', 'unverified-owner-claim');
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('sem-migration-preview-guard', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('sentinel', { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction('sentinel', 'readwrite');
      tx.objectStore('sentinel').put({ id: 'keep', value: 'unchanged' });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    });

    const before = await page.evaluate(async () => {
      const local = Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key)]);
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('sem-migration-preview-guard');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction('sentinel', 'readonly');
      const rows = await new Promise((resolve, reject) => {
        const req = tx.objectStore('sentinel').getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return { local, rows };
    });

    await page.addScriptTag({ content: bundle });
    await page.evaluate(() => {
      const guard = { localStorageReads: 0, indexedDBReads: 0, writes: [] };
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { guard.localStorageReads += 1; return window.__originalLocalStorage; }
      });
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get() { guard.indexedDBReads += 1; return window.__originalIndexedDB; }
      });
      window.__originalLocalStorage = Object.getOwnPropertyDescriptor(Storage.prototype, 'getItem');
      // Preserve native storage references before replacing the window accessors.
      Object.defineProperty(window, '__originalLocalStorage', {
        configurable: true, value: window.localStorage
      });
      Object.defineProperty(window, '__originalIndexedDB', {
        configurable: true, value: window.indexedDB
      });
      const storageProto = Storage.prototype;
      for (const method of ['setItem', 'removeItem', 'clear']) {
        const original = storageProto[method];
        storageProto[method] = function (...args) {
          guard.writes.push('localStorage.' + method);
          return original.apply(this, args);
        };
      }
      const idbProto = IDBObjectStore.prototype;
      for (const method of ['put', 'add', 'delete', 'clear']) {
        const original = idbProto[method];
        idbProto[method] = function (...args) {
          guard.writes.push('IndexedDB.' + method);
          return original.apply(this, args);
        };
      }
      window.__previewGuard = guard;
    });

    const result = await page.evaluate(() => {
      const storageEntries = [
        { key: 'semStudioV1', value: window.__originalLocalStorage.getItem.call(window.__originalLocalStorage, 'semStudioV1') },
        { key: 'semStudioV1:owner', value: window.__originalLocalStorage.getItem.call(window.__originalLocalStorage, 'semStudioV1:owner') }
      ];
      const report = window.SEMPreview.previewWorkspaceMigration({
        storageEntries, activeAccountId: 'account-A', policyVersion: 'browser-test-1'
      });
      return {
        report,
        guard: {
          localStorageReads: window.__previewGuard.localStorageReads,
          indexedDBReads: window.__previewGuard.indexedDBReads,
          writes: [...window.__previewGuard.writes]
        }
      };
    });

    assert.equal(result.report.previewOnly, true);
    assert.equal(result.report.migrationReadiness, 'review_required');
    assert.equal(result.guard.localStorageReads, 0, 'preview must not read localStorage itself');
    assert.equal(result.guard.indexedDBReads, 0, 'preview must not access IndexedDB');
    assert.deepEqual(result.guard.writes, [], 'preview must not write to either browser storage API');

    const after = await page.evaluate(async () => {
      const local = Object.keys(window.__originalLocalStorage).sort().map(key => [key, window.__originalLocalStorage.getItem(key)]);
      const db = await new Promise((resolve, reject) => {
        const req = window.__originalIndexedDB.open('sem-migration-preview-guard');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction('sentinel', 'readonly');
      const rows = await new Promise((resolve, reject) => {
        const req = tx.objectStore('sentinel').getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return { local, rows };
    });
    assert.deepEqual(after, before, 'localStorage and IndexedDB snapshots must be identical');
  } finally {
    await browser.close();
  }
});
