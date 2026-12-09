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
        : file.endsWith('.html') ? 'text/html; charset=utf-8'
        : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(data);
    });
  });
}
async function newPage(initScript) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(7000);
  if (initScript) await page.addInitScript(initScript);
  await page.goto(baseUrl + '/index.html');
  await page.getByRole('button', { name: 'Adapt my template' }).waitFor();
  const parserState = await page.evaluate(async () => {
    const response = await fetch('lesson-template-parser.js');
    const source = await response.text();
    return { status: response.status, contentType: response.headers.get('content-type'),
      containsBrowserExport: source.includes('window.SEMLessonTemplateParser'),
      parserType: typeof window.SEMLessonTemplateParser?.parseLessonTemplate };
  });
  assert.equal(parserState.parserType, 'function',
    'the browser must expose the local parser before enabling template adaptation: ' + JSON.stringify({ parserState, pageErrors }));
  return { context, page };
}
async function chooseMarkdown(page) {
  await page.locator('#openTemplateImportButton').click();
  await page.locator('#templateFile').setInputFiles({
    name: 'teacher-plan.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Plan title\nBarnoota fractions\n\n## Objectives\nBarattoonni ክፍልፋይ ያብራራሉ።\n', 'utf8')
  });
  await page.locator('#templateMappingRows select').nth(0).waitFor();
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

test('file selection and mapping preview do not change the form or saved browser data; cancel is safe', async () => {
  const { context, page } = await newPage();
  try {
    await page.locator('#title').fill('Existing unsaved title');
    const beforeTitle = await page.locator('#title').inputValue();
    const beforeStorage = await page.evaluate(key => localStorage.getItem(key), PLAN_KEY);
    await chooseMarkdown(page);
    await page.locator('#templateMappingRows select').nth(0).selectOption('title');
    await page.locator('#templateMappingRows select').nth(1).selectOption('objectives');
    await page.locator('#previewTemplateButton').click();
    assert.match(await page.locator('#templatePreviewRows').innerText(), /Barnoota fractions/);
    assert.match(await page.locator('#templatePreviewRows').innerText(), /Barattoonni ክፍልፋይ/);
    assert.equal(await page.locator('#title').inputValue(), beforeTitle);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), beforeStorage);
    await page.locator('#closeTemplateImportButton').click();
    assert.equal(await page.locator('#title').inputValue(), beforeTitle);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), beforeStorage);
  } finally { await context.close(); }
});

test('explicit apply fills a blank new draft without saving it', async () => {
  const { context, page } = await newPage();
  try {
    await chooseMarkdown(page);
    await page.locator('#templateMappingRows select').nth(0).selectOption('title');
    await page.locator('#templateMappingRows select').nth(1).selectOption('objectives');
    await page.locator('#previewTemplateButton').click();
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), false);
    await page.locator('#applyTemplateButton').click();
    assert.equal(await page.locator('#title').inputValue(), 'Barnoota fractions');
    assert.equal(await page.locator('#objectives').inputValue(), 'Barattoonni ክፍልፋይ ያብራራሉ።');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null,
      'applying the preview must not save the draft');
    assert.match(await page.locator('#templateImportStatus').innerText(), /new unsaved draft/i);
    assert.equal(await page.locator('#templateImportPanel').isVisible(), true,
      'the post-apply confirmation must remain visible until the teacher closes it');
    assert.equal(await page.locator('#closeTemplateImportButton').innerText(), 'Close');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.equal(saved[0].title, 'Barnoota fractions');
    assert.equal(saved[0].objectives, 'Barattoonni ክፍልፋይ ያብራራሉ።');
  } finally { await context.close(); }
});

test('duplicate target mappings are blocked before preview', async () => {
  const { context, page } = await newPage();
  try {
    await chooseMarkdown(page);
    const selects = page.locator('#templateMappingRows select');
    await selects.nth(0).selectOption('title');
    await selects.nth(1).selectOption('title');
    assert.equal(await page.locator('#previewTemplateButton').isDisabled(), true);
    assert.match(await page.locator('#templateImportStatus').innerText(), /mapped once|duplicate target/i);
  } finally { await context.close(); }
});

test('existing or unsaved form content is never overwritten by template apply', async () => {
  const { context, page } = await newPage();
  try {
    await page.locator('#title').fill('Teacher typed this first');
    await chooseMarkdown(page);
    await page.locator('#templateMappingRows select').nth(0).selectOption('title');
    await page.locator('#previewTemplateButton').click();
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true);
    assert.equal(await page.locator('#title').inputValue(), 'Teacher typed this first');
    assert.match(await page.locator('#templateImportStatus').innerText(), /will not overwrite/i);
  } finally { await context.close(); }
});

test('unsupported files show a readable error and leave the planner untouched', async () => {
  const { context, page } = await newPage();
  try {
    await page.locator('#openTemplateImportButton').click();
    await page.locator('#templateFile').setInputFiles({
      name: 'teacher-plan.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from('not a docx')
    });
    await page.waitForFunction(() => document.querySelector('#templateImportStatus')?.textContent.includes('Unsupported file type'));
    assert.equal(await page.locator('#title').inputValue(), '');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), null);
  } finally { await context.close(); }
});

test('template apply remains local and makes no storage write when saved-plan reads are blocked', async () => {
  const { context, page } = await newPage(() => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    window.__planWriteAttempted = false;
    Storage.prototype.getItem = function (key) {
      if (key === 'sem_teacher_plans_mvp_v1') throw new DOMException('Denied', 'SecurityError');
      return get.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === 'sem_teacher_plans_mvp_v1') window.__planWriteAttempted = true;
      return set.call(this, key, value);
    };
  });
  try {
    await page.locator('#storageRecoveryNotice').waitFor({ state: 'visible' });
    await chooseMarkdown(page);
    await page.locator('#templateMappingRows select').nth(0).selectOption('title');
    await page.locator('#previewTemplateButton').click();
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), false,
      'creating an unsaved local draft does not write browser storage');
    await page.locator('#applyTemplateButton').click();
    assert.equal(await page.locator('#title').inputValue(), 'Barnoota fractions');
    assert.equal(await page.evaluate(() => window.__planWriteAttempted), false);
  } finally { await context.close(); }
});
