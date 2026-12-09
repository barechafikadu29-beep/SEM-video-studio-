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

test('closing and reopening template import preserves the unsaved lesson form and saved plans', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  try {
    await page.goto(baseUrl + '/index.html');
    assert.equal(await page.evaluate(() => typeof window.SEMLessonTemplateParser?.parseLessonTemplate), 'function');

    const savedPlan = {
      id: 'synthetic-saved-plan-1',
      title: 'Previously saved teacher plan',
      language: 'English',
      sourceLanguage: 'Afaan Oromoo',
      duration: '40',
      status: 'Draft',
      objectives: 'Learners explain the main idea'
    };
    await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
      key: PLAN_KEY, value: [savedPlan]
    });
    await page.reload();
    const savedBytesBefore = await page.evaluate(key => localStorage.getItem(key), PLAN_KEY);

    await page.locator('#title').fill('My unsaved lesson draft');
    await page.locator('#language').selectOption({ label: 'Amharic' });
    await page.locator('#sourceLanguage').selectOption({ label: 'Afaan Oromoo' });
    await page.locator('#objectives').fill('Students compare two ideas and explain their reasoning.');
    await page.locator('#activities').fill('Teacher models; learners practise in pairs.');
    await page.locator('#alignmentObjectives').fill('Compare two ideas\\nExplain the reasoning');
    const formBefore = await page.evaluate(() => Object.fromEntries(
      ['title', 'language', 'sourceLanguage', 'objectives', 'activities', 'alignmentObjectives']
        .map(id => [id, document.getElementById(id).value])
    ));

    await page.locator('#openTemplateImportButton').click();
    await page.locator('#templateFile').setInputFiles({
      name: 'close-reopen-protection.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Template must not replace teacher work' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });

    await page.locator('#closeTemplateImportButton').click();
    assert.equal(await page.locator('#templateImportPanel').isVisible(), false);
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(
      ['title', 'language', 'sourceLanguage', 'objectives', 'activities', 'alignmentObjectives']
        .map(id => [id, document.getElementById(id).value])
    )), formBefore, 'closing the importer must not clear or replace any unsaved lesson fields');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBytesBefore,
      'closing the importer must not rewrite saved lesson plans');

    await page.locator('#openTemplateImportButton').click();
    assert.equal(await page.locator('#templateImportPanel').isVisible(), true);
    assert.equal(await page.locator('#templateFile').inputValue(), '',
      'reopening must start with a cleared file picker, not a stale prior selection');
    assert.equal(await page.locator('#templateMappingStage').isVisible(), false);
    assert.equal(await page.locator('#templatePreviewStage').isVisible(), false);

    await page.locator('#templateFile').setInputFiles({
      name: 'close-reopen-protection.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ title: 'Second template must not replace teacher work' }), 'utf8')
    });
    await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
    await page.locator('#templateMappingRows select').first().selectOption('title');
    await page.locator('#previewTemplateButton').click();
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true,
      'the reopened importer must still refuse to apply a template over the teacher draft');
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(
      ['title', 'language', 'sourceLanguage', 'objectives', 'activities', 'alignmentObjectives']
        .map(id => [id, document.getElementById(id).value])
    )), formBefore, 'reopening and previewing another file must preserve the exact unsaved form');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBytesBefore,
      'the saved plan bytes must remain unchanged throughout close, reopen and preview');
    assert.match(await page.locator('#templateImportStatus').innerText(), /will not overwrite/i);
  } finally {
    await context.close();
  }
});
