'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const KEY = 'sem_teacher_plans_mvp_v1';
const DRAFT_KEY = 'sem_teacher_unsaved_form_v1';
let server;
let browser;
let baseUrl;

function startStaticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const filePath = path.resolve(root, '.' + pathname);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      const type = filePath.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : filePath.endsWith('.html') ? 'text/html; charset=utf-8'
        : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    });
  });
}

async function newPlannerPage() {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(baseUrl + '/index.html');
  return { context, page };
}

test.before(async () => {
  server = startStaticServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true });
});

test.after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

test('continues safely when temporary session draft writes are blocked', async () => {
  const context = await browser.newContext();
  await context.addInitScript(({ draftKey }) => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === window.sessionStorage && key === draftKey) {
        throw new DOMException('Temporary storage is full', 'QuotaExceededError');
      }
      return originalSetItem.call(this, key, value);
    };
  }, { draftKey: DRAFT_KEY });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(baseUrl + '/index.html');
    await page.locator('#title').fill('Plan saved without temporary recovery');
    await page.locator('#objectives').fill('Describe one key idea.');
    assert.deepEqual(pageErrors, [], 'best-effort session recovery failure must not break the planner');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null,
      'typing must not write temporary form content into saved lesson storage');

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#savedList button[data-action="open"]').waitFor();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Plan saved without temporary recovery');
    assert.deepEqual(pageErrors, [], 'explicit Save must still work when sessionStorage is unavailable');
  } finally {
    await context.close();
  }
});

test('discards unreadable temporary session draft without changing saved lesson bytes', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await page.locator('#title').fill('Saved lesson remains available');
    await page.locator('#objectives').fill('Identify the main point.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#savedList button[data-action="open"]').waitFor();
    const savedBefore = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.evaluate(({ key, draftKey }) => {
      sessionStorage.setItem(draftKey, JSON.stringify({
        version: 1,
        editingId: null,
        values: { title: 'Temporary content that cannot be read' }
      }));
      sessionStorage.setItem('__sem_test_block_draft_read__', 'yes');
    }, { key: DRAFT_KEY, draftKey: DRAFT_KEY });
    await context.addInitScript(({ draftKey }) => {
      if (sessionStorage.getItem('__sem_test_block_draft_read__') !== 'yes') return;
      const originalGetItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function (name) {
        if (this === window.sessionStorage && name === draftKey) {
          throw new DOMException('Session storage access denied', 'SecurityError');
        }
        return originalGetItem.call(this, name);
      };
    }, { draftKey: DRAFT_KEY });

    await page.reload();
    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#unsavedDraftRecoveryNotice').innerText(),
      /could not be safely restored|discarded|unavailable|could not recover/i);
    assert.equal(await page.locator('#title').inputValue(), '');
    assert.match(await page.locator('#savedList').innerText(), /Saved lesson remains available/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), savedBefore,
      'failure to read temporary session data must not rewrite saved lesson bytes');
  } finally {
    await context.close();
  }
});
