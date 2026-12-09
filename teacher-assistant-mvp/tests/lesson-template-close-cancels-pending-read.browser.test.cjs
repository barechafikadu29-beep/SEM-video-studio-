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

test('closing the importer cancels a pending read so it cannot reappear after reopening', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.addInitScript(() => {
      const originalArrayBuffer = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function () {
        if (this instanceof File && this.name === 'pending-then-cancelled.json') {
          const file = this;
          window.__pendingReadStarted = true;
          return new Promise((resolve, reject) => {
            window.__releasePendingRead = async () => {
              try {
                resolve(await originalArrayBuffer.call(file));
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

    const savedPlan = {
      id: 'synthetic-preserved-plan',
      title: 'Saved plan must remain untouched',
      language: 'English',
      sourceLanguage: 'Afaan Oromoo',
      duration: '40',
      status: 'Draft',
      objectives: 'A saved objective'
    };
    await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
      key: PLAN_KEY, value: [savedPlan]
    });
    await page.reload();
    const savedBytesBefore = await page.evaluate(key => localStorage.getItem(key), PLAN_KEY);

    await page.locator('#title').fill('Teacher unsaved work');
    await page.locator('#objectives').fill('Keep this unsaved objective exactly as written.');
    const formBefore = await page.evaluate(() => ({
      title: document.getElementById('title').value,
      objectives: document.getElementById('objectives').value
    }));

    await page.locator('#openTemplateImportButton').click();
    const picker = page.locator('#templateFile');
    await picker.setInputFiles({
      name: 'pending-then-cancelled.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Must never appear after cancellation' }), 'utf8')
    });
    await page.waitForFunction(() => window.__pendingReadStarted === true);

    await page.locator('#closeTemplateImportButton').click();
    assert.equal(await page.locator('#templateImportPanel').isVisible(), false);
    assert.deepEqual(await page.evaluate(() => ({
      title: document.getElementById('title').value,
      objectives: document.getElementById('objectives').value
    })), formBefore, 'closing the importer must preserve unsaved teacher work');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBytesBefore,
      'closing the importer must not rewrite saved lesson plans');

    await page.locator('#openTemplateImportButton').click();
    assert.equal(await picker.inputValue(), '');
    assert.equal(await page.locator('#templateMappingStage').isVisible(), false);
    assert.equal(await page.locator('#templatePreviewStage').isVisible(), false);
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true);

    await page.evaluate(async () => {
      await window.__releasePendingRead();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    assert.equal(await page.locator('#templateMappingStage').isVisible(), false,
      'completion of the cancelled read must not resurrect the mapping stage');
    assert.equal(await page.locator('#templatePreviewStage').isVisible(), false,
      'completion of the cancelled read must not resurrect a preview');
    assert.equal(await picker.inputValue(), '', 'the cancelled file must not be restored in the picker');
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true);
    assert.deepEqual(await page.evaluate(() => ({
      title: document.getElementById('title').value,
      objectives: document.getElementById('objectives').value
    })), formBefore);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBytesBefore);

    await picker.setInputFiles({
      name: 'fresh-after-cancel.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Fresh file after cancellation' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });
    assert.match(await page.locator('#templatePreviewRows').innerText(), /Fresh file after cancellation/);
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true,
      'a fresh template must still not overwrite the teacher’s non-empty unsaved draft');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBytesBefore);
  } finally {
    await context.close();
  }
});
