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

test('two tabs recover their own unsaved lesson drafts without overwriting each other or saved plans', async () => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  const pageErrors = [];
  first.on('pageerror', error => pageErrors.push('first: ' + error.message));
  second.on('pageerror', error => pageErrors.push('second: ' + error.message));
  try {
    await Promise.all([first.goto(baseUrl + '/index.html'), second.goto(baseUrl + '/index.html')]);

    await first.locator('#title').fill('Draft belonging to tab one');
    await first.locator('#objectives').fill('Tab one objective.');
    await second.locator('#title').fill('Draft belonging to tab two');
    await second.locator('#objectives').fill('Tab two objective.');

    const firstSnapshot = await first.evaluate(key => JSON.parse(sessionStorage.getItem(key)), DRAFT_KEY);
    const secondSnapshot = await second.evaluate(key => JSON.parse(sessionStorage.getItem(key)), DRAFT_KEY);
    assert.equal(firstSnapshot.values.title, 'Draft belonging to tab one');
    assert.equal(secondSnapshot.values.title, 'Draft belonging to tab two');
    assert.equal(await first.evaluate(key => localStorage.getItem(key), PLAN_KEY), null);
    assert.equal(await second.evaluate(key => localStorage.getItem(key), PLAN_KEY), null);

    await Promise.all([first.reload(), second.reload()]);
    assert.equal(await first.locator('#title').inputValue(), 'Draft belonging to tab one');
    assert.equal(await first.locator('#objectives').inputValue(), 'Tab one objective.');
    assert.equal(await second.locator('#title').inputValue(), 'Draft belonging to tab two');
    assert.equal(await second.locator('#objectives').inputValue(), 'Tab two objective.');

    await first.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const savedByFirst = await first.evaluate(key => localStorage.getItem(key), PLAN_KEY);
    const onePlan = JSON.parse(savedByFirst);
    assert.equal(onePlan.length, 1);
    assert.equal(onePlan[0].title, 'Draft belonging to tab one');

    await second.reload();
    assert.equal(await second.locator('#title').inputValue(), 'Draft belonging to tab two',
      'saving in tab one must not clear tab two temporary session snapshot');
    assert.equal(await second.locator('#objectives').inputValue(), 'Tab two objective.');
    assert.equal(await second.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedByFirst,
      'restoring tab two must not rewrite the plan saved by tab one');

    await second.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const both = await second.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.equal(both.length, 2);
    assert.deepEqual(new Set(both.map(plan => plan.title)), new Set([
      'Draft belonging to tab one',
      'Draft belonging to tab two'
    ]));
    assert.deepEqual(pageErrors, []);
  } finally {
    await context.close();
  }
});
