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

test('rejects an invalid backup without changing any previously saved lesson bytes', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(baseUrl + '/index.html');
    await page.locator('#title').fill('Existing teacher lesson');
    await page.locator('#objectives').fill('Explain the key concept.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#savedList button[data-action="open"]').waitFor();

    const savedBefore = await page.evaluate(key => localStorage.getItem(key), PLAN_KEY);
    assert.ok(savedBefore, 'the original lesson must be saved before the invalid import');

    const invalidBackup = [{
      id: 'invalid-import-plan',
      title: 'Invalid imported lesson',
      objectives: '',
      duration: '40',
      language: 'English',
      sourceLanguage: '',
      status: 'Draft'
    }];
    const alertPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'invalid-sem-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(invalidBackup), 'utf8')
    });
    const alert = await alertPromise;
    assert.equal(alert.type(), 'alert');
    assert.match(alert.message(), /needs a title and learning objectives/i);
    await alert.accept();

    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBefore,
      'invalid import must preserve the exact previously saved localStorage bytes');
    assert.match(await page.locator('#savedList').innerText(), /Existing teacher lesson/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Invalid imported lesson/);
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Existing teacher lesson');
  } finally {
    await context.close();
  }
});
