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

test('editing an unmapped field after preview blocks all template changes', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.goto(baseUrl + '/index.html');
    assert.equal(await page.evaluate(() => typeof window.SEMLessonTemplateParser?.parseLessonTemplate), 'function');
    await page.locator('#openTemplateImportButton').click();
    await page.locator('#templateFile').setInputFiles({
      name: 'unmapped-edit-protection.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Imported title must not be applied' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });

    await page.locator('#objectives').fill('Teacher added an objective after preview');
    await page.locator('#applyTemplateButton').click();

    assert.equal(await page.locator('#title').inputValue(), '',
      'even mapped template fields must remain untouched after any teacher edit');
    assert.equal(await page.locator('#objectives').inputValue(), 'Teacher added an objective after preview',
      'the teacher edit to an unmapped field must be preserved');
    assert.match(await page.locator('#templateImportStatus').innerText(), /no longer a blank new draft/i);
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null,
      'blocking stale template application must not create or change saved plans');
  } finally {
    await context.close();
  }
});
