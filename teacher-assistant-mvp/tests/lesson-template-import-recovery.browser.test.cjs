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

async function openPage() {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(baseUrl + '/index.html');
  assert.equal(await page.evaluate(() => typeof window.SEMLessonTemplateParser?.parseLessonTemplate), 'function');
  await page.locator('#openTemplateImportButton').click();
  return { context, page };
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

test('malformed file can be corrected and reselected with the same filename', async () => {
  const { context, page } = await openPage();
  try {
    const picker = page.locator('#templateFile');
    await picker.setInputFiles({
      name: 'same-template.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"title":', 'utf8')
    });
    await page.waitForFunction(() => document.querySelector('#templateImportStatus')?.textContent.includes('JSON file is malformed'));
    assert.equal(await picker.inputValue(), '', 'failed selection must be cleared so the same file can be selected again');
    assert.equal(await page.locator('#templateMappingStage').isVisible(), false);
    assert.equal(await page.locator('#title').inputValue(), '');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null);

    await picker.setInputFiles({
      name: 'same-template.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Corrected lesson' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#templateMappingRows select').count(), 1,
      'the corrected file must produce a fresh mapping row');
    assert.match(await page.locator('#templateMappingRows').innerText(), /Map section "title" to/);
    assert.equal(await picker.inputValue(), 'C:\\fakepath\\same-template.json');
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#applyTemplateButton').click();
    assert.equal(await page.locator('#title').inputValue(), 'Corrected lesson');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null,
      'recovery and apply must remain unsaved until the teacher explicitly saves');
  } finally {
    await context.close();
  }
});

test('closing the template panel restores keyboard focus to its launcher', async () => {
  const { context, page } = await openPage();
  try {
    await page.locator('#closeTemplateImportButton').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'openTemplateImportButton');
    assert.equal(await page.locator('#templateImportPanel').isVisible(), false);
  } finally {
    await context.close();
  }
});
