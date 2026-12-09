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

test('a superseded file-read rejection cannot clear or replace the latest successful template preview', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.addInitScript(() => {
      const originalArrayBuffer = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function () {
        if (this instanceof File && this.name === 'slow-rejected-template.json') {
          window.__oldReadStarted = true;
          return new Promise((resolve, reject) => {
            window.__rejectOldRead = () => reject(new Error('Synthetic delayed read failure'));
          });
        }
        return originalArrayBuffer.call(this);
      };
    });

    await page.goto(baseUrl + '/index.html');
    assert.equal(await page.evaluate(() => typeof window.SEMLessonTemplateParser?.parseLessonTemplate), 'function');
    await page.locator('#openTemplateImportButton').click();
    const picker = page.locator('#templateFile');

    await picker.setInputFiles({
      name: 'slow-rejected-template.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Obsolete failed template' }), 'utf8')
    });
    await page.waitForFunction(() => window.__oldReadStarted === true);
    assert.equal(await page.locator('#templateMappingStage').isVisible(), false);
    assert.equal(await page.locator('#templatePreviewStage').isVisible(), false);
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true);

    await picker.setInputFiles({
      name: 'latest-successful-template.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Latest successful template' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });
    const previewBefore = await page.locator('#templatePreviewRows').innerText();
    assert.match(previewBefore, /Latest successful template/);
    assert.equal(await page.locator('#applyTemplateButton').isEnabled(), true);
    const statusBefore = await page.locator('#templateImportStatus').innerText();
    const pickerBefore = await picker.inputValue();

    await page.evaluate(() => window.__rejectOldRead());
    await page.waitForTimeout(0);

    assert.equal(await page.locator('#templatePreviewStage').isVisible(), true,
      'a stale rejection must not hide the current successful preview');
    assert.equal(await page.locator('#templateMappingStage').isVisible(), false);
    assert.equal(await page.locator('#applyTemplateButton').isEnabled(), true,
      'a stale rejection must not disable the current valid apply action');
    assert.equal(await page.locator('#templatePreviewRows').innerText(), previewBefore);
    assert.equal(await page.locator('#templateImportStatus').innerText(), statusBefore,
      'a stale error must not replace the current template status announcement');
    assert.equal(await picker.inputValue(), pickerBefore,
      'a stale error must not clear the latest selected file');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null,
      'previewing templates must not save or rewrite lesson plans');

    await page.locator('#applyTemplateButton').click();
    assert.equal(await page.locator('#title').inputValue(), 'Latest successful template',
      'only the latest successful template can be applied');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null,
      'applying a template creates an unsaved draft only');
  } finally {
    await context.close();
  }
});
