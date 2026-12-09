'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const PLAN_KEY = 'sem_teacher_plans_mvp_v1';
let server, browser, baseUrl;

function staticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) return res.writeHead(403).end('Forbidden');
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : file.endsWith('.json') ? 'application/json; charset=utf-8'
        : file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(data);
    });
  });
}

test.before(async () => {
  server = staticServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true });
});

test.after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

test('teacher edits made after preview are preserved and template apply is blocked', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.goto(baseUrl + '/index.html');
    assert.equal(await page.evaluate(() => typeof window.SEMLessonTemplateParser?.parseLessonTemplate), 'function');
    await page.locator('#openTemplateImportButton').click();
    const picker = page.locator('#templateFile');
    await picker.setInputFiles({
      name: 'teacher-edit-protection.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Imported template title' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });

    await page.locator('#title').fill('Teacher edited this after preview');
    assert.equal(await page.locator('#applyTemplateButton').isEnabled(), true,
      'the preview-time button state may be stale; the apply handler must recheck the form');

    await page.locator('#applyTemplateButton').click();
    assert.equal(await page.locator('#title').inputValue(), 'Teacher edited this after preview',
      'the teacher’s later edit must not be overwritten by a stale preview');
    assert.match(await page.locator('#templateImportStatus').innerText(), /no longer a blank new draft/i);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null,
      'a blocked apply must not create or change saved plans');
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true);
  } finally {
    await context.close();
  }
});
