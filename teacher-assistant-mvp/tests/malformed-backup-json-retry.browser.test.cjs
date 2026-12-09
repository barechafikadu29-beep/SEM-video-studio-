'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const PLAN_KEY = 'sem_teacher_plans_mvp_v1';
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

test('malformed backup JSON preserves saved lessons and allows same-file-name retry', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(baseUrl + '/index.html');
    await page.locator('#title').fill('Original saved lesson');
    await page.locator('#objectives').fill('Describe the essential idea.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#savedList button[data-action="open"]').waitFor();
    const savedBefore = await page.evaluate(key => localStorage.getItem(key), PLAN_KEY);
    assert.ok(savedBefore);

    const malformedAlertPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'teacher-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"plans": [ this is not valid JSON ]', 'utf8')
    });
    const malformedAlert = await malformedAlertPromise;
    assert.equal(malformedAlert.type(), 'alert');
    assert.ok(malformedAlert.message(), 'the parse failure should be explained to the teacher');
    await malformedAlert.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBefore,
      'malformed JSON must not alter existing saved-plan bytes');
    assert.match(await page.locator('#savedList').innerText(), /Original saved lesson/);
    assert.equal(await page.locator('#importFile').inputValue(), '',
      'the failed file selection must clear so the teacher can retry the same filename');

    const validBackup = [{
      id: 'recovered-valid-import',
      title: 'Recovered backup lesson',
      objectives: 'Compare the two central ideas.',
      duration: '40',
      language: 'English',
      sourceLanguage: 'Afaan Oromoo',
      status: 'Draft'
    }];
    const confirmPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'teacher-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(validBackup), 'utf8')
    });
    const confirmation = await confirmPromise;
    assert.equal(confirmation.type(), 'confirm');
    const successPromise = page.waitForEvent('dialog');
    await confirmation.accept();
    const success = await successPromise;
    assert.equal(success.type(), 'alert');
    assert.match(success.message(), /merged successfully/i);
    await success.accept();

    const savedAfter = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.equal(savedAfter.length, 2);
    assert.deepEqual(new Set(savedAfter.map(plan => plan.title)), new Set([
      'Original saved lesson',
      'Recovered backup lesson'
    ]));
    assert.equal(savedAfter.find(plan => plan.title === 'Recovered backup lesson').sourceLanguage, 'Afaan Oromoo');
    assert.deepEqual(pageErrors, []);
  } finally {
    await context.close();
  }
});
