'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const KEY = 'sem_teacher_plans_mvp_v1';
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
async function upload(page, name, mimeType, text) {
  await page.locator('#templateFile').setInputFiles({ name, mimeType, buffer: Buffer.from(text, 'utf8') });
  await page.locator('#templateMappingStage').waitFor({ state: 'visible' });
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

test('CSV and TSV templates can be mapped and previewed without writing saved plans', async () => {
  for (const sample of [
    { name: 'teacher.csv', mime: 'text/csv', content: 'Plan title,Learning objectives\nFractions lesson,Compare two fractions\n' },
    { name: 'teacher.tsv', mime: 'text/tab-separated-values', content: 'Plan title\tLearning objectives\nBarnoota\tBarattoonni ይማራሉ።\n' }
  ]) {
    const { context, page } = await openPage();
    try {
      await upload(page, sample.name, sample.mime, sample.content);
      const selects = page.locator('#templateMappingRows select');
      await selects.nth(0).selectOption('title');
      await selects.nth(1).selectOption('objectives');
      await page.locator('#previewTemplateButton').click();
      assert.match(await page.locator('#templatePreviewRows').innerText(), /Plan title|Learning objectives/);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null);
      assert.equal(await page.locator('#title').inputValue(), '');
      assert.equal(await page.locator('#objectives').inputValue(), '');
    } finally { await context.close(); }
  }
});

test('JSON template can map content language and source material language independently', async () => {
  const { context, page } = await openPage();
  try {
    await upload(page, 'lesson.json', 'application/json', JSON.stringify({
      title: 'Afaan Oromoo lesson',
      language: 'Afaan Oromoo',
      sourceLanguage: 'Amharic',
      objectives: 'Barattoonni ትርጉም ይገልጻሉ።'
    }));
    const selects = page.locator('#templateMappingRows select');
    await selects.nth(0).selectOption('title');
    await selects.nth(1).selectOption('language');
    await selects.nth(2).selectOption('sourceLanguage');
    await selects.nth(3).selectOption('objectives');
    await page.locator('#previewTemplateButton').click();
    await page.locator('#applyTemplateButton').click();
    assert.equal(await page.locator('#language').inputValue(), 'Afaan Oromoo');
    assert.equal(await page.locator('#sourceLanguage').inputValue(), 'Amharic');
    assert.equal(await page.locator('#title').inputValue(), 'Afaan Oromoo lesson');
    assert.equal(await page.locator('#objectives').inputValue(), 'Barattoonni ትርጉም ይገልጻሉ።');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null);
  } finally { await context.close(); }
});

test('unsupported values for typed SEM fields block apply without changing the form', async () => {
  const { context, page } = await openPage();
  try {
    await upload(page, 'duration.csv', 'text/csv', 'Duration\n999\n');
    await page.locator('#templateMappingRows select').first().selectOption('duration');
    await page.locator('#previewTemplateButton').click();
    assert.equal(await page.locator('#applyTemplateButton').isDisabled(), true);
    assert.match(await page.locator('#templatePreviewRows').innerText(), /between 1 and 600/i);
    assert.equal(await page.locator('#duration').inputValue(), '40');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null);
  } finally { await context.close(); }
});

test('keyboard-only mapping, preview and apply work for a new unsaved draft', async () => {
  const { context, page } = await openPage();
  try {
    await upload(page, 'keyboard.csv', 'text/csv', 'Title,Objectives\nKeyboard lesson,Explain a concept\n');
    const selects = page.locator('#templateMappingRows select');
    await selects.nth(0).focus();
    await page.keyboard.press('ArrowDown'); // Leave unmapped -> Plan title
    await page.keyboard.press('Enter'); // commit the native select value and fire change
    await page.keyboard.press('Tab'); // second mapping select
    assert.equal(await page.evaluate(() => document.activeElement.id), 'templateMap1');
    await page.keyboard.press('Tab'); // Leave the second section unmapped; one explicit mapping is sufficient
    // The native select's first ArrowDown commits the Plan title mapping; tab order reaches Preview.
    await page.keyboard.press('Tab'); // Preview mapped fields
    assert.equal(await page.evaluate(() => document.activeElement.id), 'previewTemplateButton');
    await page.keyboard.press('Enter');
    await page.locator('#templatePreviewStage').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#backToTemplateMappingButton').evaluate(node => document.activeElement === node), true);
    await page.keyboard.press('Tab'); // Apply to new draft
    assert.equal(await page.locator('#applyTemplateButton').evaluate(node => document.activeElement === node), true);
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#title').inputValue(), 'Keyboard lesson');
    assert.equal(await page.locator('#objectives').inputValue(), 'Explain a concept');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null);
  } finally { await context.close(); }
});
