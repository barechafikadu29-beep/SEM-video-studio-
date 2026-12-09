'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const PLAN_KEY = 'sem_teacher_plans_mvp_v1';
const DRAFT_KEY = 'sem_teacher_unsaved_form_v1';
const FAIL_KEY = '__sem_test_fail_next_plan_write__';
let server;
let browser;
let baseUrl;

function staticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : file.endsWith('.json') ? 'application/json; charset=utf-8'
        : file.endsWith('.html') ? 'text/html; charset=utf-8'
        : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    });
  });
}

test.before(async () => {
  server = staticServer();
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

test('preserves an unsaved lesson and retries after a saved-plan storage write fails', async () => {
  const context = await browser.newContext();
  await context.addInitScript(({ planKey, failKey }) => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === window.localStorage && key === planKey &&
          window.sessionStorage.getItem(failKey) === 'yes') {
        window.sessionStorage.removeItem(failKey);
        throw new DOMException('Simulated local storage quota failure', 'QuotaExceededError');
      }
      return originalSetItem.call(this, key, value);
    };
  }, { planKey: PLAN_KEY, failKey: FAIL_KEY });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(baseUrl + '/index.html');

    await page.locator('#title').fill('Previously saved lesson');
    await page.locator('#objectives').fill('Explain the starting concept.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#savedList button[data-action="open"]').waitFor();
    const savedBefore = await page.evaluate(key => localStorage.getItem(key), PLAN_KEY);
    assert.ok(savedBefore);

    await page.getByRole('button', { name: /New plan/ }).click();
    await page.locator('#title').fill('New lesson awaiting a safe retry');
    await page.locator('#objectives').fill('Describe the next concept.');
    const draftBeforeFailure = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), DRAFT_KEY);
    assert.equal(draftBeforeFailure.values.title, 'New lesson awaiting a safe retry');
    await page.evaluate(key => sessionStorage.setItem(key, 'yes'), FAIL_KEY);

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#storageWriteNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#storageWriteNotice').innerText(),
      /could not be saved|previously saved plans are unchanged|retry/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBefore,
      'failed save must leave the exact existing saved-plan bytes untouched');
    assert.equal(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).values.title, DRAFT_KEY),
      'New lesson awaiting a safe retry',
      'the temporary unsaved draft must remain available after the failed save');
    assert.deepEqual(pageErrors, []);

    await page.reload();
    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#title').inputValue(), 'New lesson awaiting a safe retry');
    assert.equal(await page.locator('#objectives').inputValue(), 'Describe the next concept.');
    assert.match(await page.locator('#savedList').innerText(), /Previously saved lesson/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBefore,
      'reloading the recovered draft must not mutate saved lesson data');

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const savedAfterRetry = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.equal(savedAfterRetry.length, 2);
    assert.deepEqual(new Set(savedAfterRetry.map(plan => plan.title)), new Set([
      'Previously saved lesson',
      'New lesson awaiting a safe retry'
    ]));
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), DRAFT_KEY), null,
      'successful explicit Save must clear the temporary draft');
    assert.deepEqual(pageErrors, []);
  } finally {
    await context.close();
  }
});
