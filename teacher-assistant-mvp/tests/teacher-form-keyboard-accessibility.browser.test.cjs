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

test('teacher can complete and save a lesson plan with keyboard navigation alone', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(baseUrl + '/index.html');

    const labelAudit = await page.locator('#lessonForm').evaluate(form =>
      Array.from(form.querySelectorAll('input, textarea, select')).map(control => ({
        id: control.id,
        labelCount: control.labels ? control.labels.length : 0
      }))
    );
    assert.ok(labelAudit.length > 10, 'the lesson form should expose its complete set of controls');
    assert.deepEqual(labelAudit.filter(item => !item.id || item.labelCount !== 1), [],
      'each lesson form input, textarea and select must have exactly one associated label');

    await page.locator('#title').focus();
    await page.keyboard.type('Keyboard-created lesson plan');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'language',
      'Tab from the title must move to the content-language selector');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sourceLanguage',
      'source-material language must be independently keyboard reachable');

    for (let i = 0; i < 9; i++) await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'objectives',
      'keyboard order must reach learning objectives after the learner context');
    await page.keyboard.type('Learners will explain the main concept in their own words.');

    for (let i = 0; i < 14; i++) await page.keyboard.press('Tab');
    const saveFocus = await page.evaluate(() => ({
      id: document.activeElement.id,
      type: document.activeElement.type,
      text: document.activeElement.textContent.trim()
    }));
    assert.equal(saveFocus.type, 'submit');
    assert.match(saveFocus.text, /Save lesson plan/i,
      'the Save action must be reachable in the form tab order');

    await page.keyboard.press('Enter');
    await page.locator('#savedList button[data-action="open"]').waitFor();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Keyboard-created lesson plan');
    assert.equal(saved[0].objectives, 'Learners will explain the main concept in their own words.');
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), DRAFT_KEY), null,
      'successful keyboard-only Save must clear the temporary unsaved draft');
    assert.deepEqual(pageErrors, []);
  } finally {
    await context.close();
  }
});
