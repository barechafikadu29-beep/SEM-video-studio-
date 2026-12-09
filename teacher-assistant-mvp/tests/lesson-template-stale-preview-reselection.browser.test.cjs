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

test('a pending replacement file cannot leave an older preview actionable or overwrite a newer selection', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.addInitScript(() => {
      const originalArrayBuffer = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function () {
        if (this instanceof File && this.name === 'delayed-template.json') {
          const file = this;
          window.__delayedReadStarted = true;
          return new Promise((resolve, reject) => {
            window.__releaseDelayedRead = async () => {
              try {
                const bytes = await originalArrayBuffer.call(file);
                window.__delayedReadReleased = true;
                resolve(bytes);
              } catch (error) {
                reject(error);
              }
            };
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
      name: 'first-template.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'First preview' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#applyTemplateButton').isEnabled(), true);

    await picker.setInputFiles({
      name: 'delayed-template.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Slow older selection' }), 'utf8')
    });
    await page.waitForFunction(() => window.__delayedReadStarted === true);
    assert.equal(await page.locator('#templatePreviewStage').isVisible(), false,
      'selecting a replacement file must immediately hide the previous preview');
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true,
      'the previous template must not remain actionable while the new file is being read');
    assert.equal(await page.locator('#templateMappingStage').isVisible(), false);

    await picker.setInputFiles({
      name: 'latest-template.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Latest selected template' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });
    assert.match(await page.locator('#templatePreviewRows').innerText(), /Latest selected template/);

    await page.evaluate(async () => {
      await window.__releaseDelayedRead();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    assert.equal(await page.locator('#templatePreviewStage').isVisible(), true,
      'completion of the older read must not replace the newer preview');
    assert.match(await page.locator('#templatePreviewRows').innerText(), /Latest selected template/);
    assert.doesNotMatch(await page.locator('#templatePreviewRows').innerText(), /Slow older selection/);
    assert.equal(await page.locator('#applyTemplateButton').isEnabled(), true);

    await page.locator('#applyTemplateButton').click();
    assert.equal(await page.locator('#title').inputValue(), 'Latest selected template',
      'only the latest selected file may be applied');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null,
      'applying the latest template still creates only an unsaved draft');
  } finally {
    await context.close();
  }
});
