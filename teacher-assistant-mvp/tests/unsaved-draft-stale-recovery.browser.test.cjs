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

async function saveOnePlan(page) {
  await page.locator('#title').fill('Saved lesson before recovery check');
  await page.locator('#objectives').fill('Explain the main idea with an example.');
  await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
  await page.locator('#savedList button[data-action="open"]').first().waitFor();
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

test('discards malformed temporary session draft without changing saved lesson bytes', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await saveOnePlan(page);
    const savedBefore = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), {
      key: DRAFT_KEY,
      value: '{"version":1,"values":'
    });
    await page.reload();

    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#unsavedDraftRecoveryNotice').innerText(), /could not be safely restored and was discarded/i);
    assert.equal(await page.locator('#title').inputValue(), '');
    assert.match(await page.locator('#savedList').innerText(), /Saved lesson before recovery check/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), savedBefore,
      'discarding malformed temporary data must not rewrite saved lessons');
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), DRAFT_KEY), null,
      'malformed temporary data should be cleared after rejection');
  } finally {
    await context.close();
  }
});

test('discards a recovered edit whose saved lesson no longer exists', async () => {
  const { context, page } = await newPlannerPage();
  try {
    await saveOnePlan(page);
    await page.locator('#savedList button[data-action="open"]').first().click();
    await page.locator('#title').fill('Unsaved edit for a removed lesson');
    const originalDraft = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), DRAFT_KEY);
    assert.ok(originalDraft && originalDraft.editingId, 'editing snapshot should identify its saved lesson');

    // Simulate that the referenced saved lesson was removed in another legitimate workspace action.
    await page.evaluate(key => localStorage.setItem(key, '[]'), KEY);
    const savedAfterRemoval = await page.evaluate(key => localStorage.getItem(key), KEY);
    await page.reload();

    await page.locator('#unsavedDraftRecoveryNotice').waitFor({ state: 'visible' });
    assert.match(await page.locator('#unsavedDraftRecoveryNotice').innerText(), /could not be safely restored and was discarded/i);
    assert.equal(await page.locator('#title').inputValue(), '');
    assert.equal(await page.locator('#formHeading').innerText(), 'Create a lesson plan');
    assert.equal(await page.locator('#savedList').innerText(), 'Your saved plans will appear here.');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), savedAfterRemoval,
      'stale temporary edit must not recreate or overwrite a deleted saved lesson');
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), DRAFT_KEY), null,
      'stale temporary edit should be cleared after rejection');
  } finally {
    await context.close();
  }
});
