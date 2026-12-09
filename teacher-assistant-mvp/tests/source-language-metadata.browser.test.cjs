'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');

function staticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) return res.writeHead(403).end('Forbidden');
    fs.readFile(file, (err, data) => {
      if (err) return res.writeHead(404).end('Not found');
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8' :
        file.endsWith('.json') ? 'application/json; charset=utf-8' :
        file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(data);
    });
  });
}

test('source language stays separate, survives reload and backup round-trip, and supports legacy plans', async () => {
  const server = staticServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const browser = await chromium.launch({ headless: true });
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      if (localStorage.getItem('sem_teacher_plans_mvp_v1') === null) {
        localStorage.setItem('sem_teacher_plans_mvp_v1', JSON.stringify([{
        id: 'legacy-plan-1',
        title: 'Legacy lesson plan',
        objectives: 'Learners explain the concept.',
        duration: '40',
        language: 'English',
        status: 'Draft'
        }]));
      }
    });
    await page.goto(baseUrl + '/index.html');
    await page.locator('#savedList button[data-action="open"]').first().click();
    assert.equal(await page.locator('#language').inputValue(), 'English');
    assert.equal(await page.locator('#sourceLanguage').inputValue(), '', 'legacy plans default to not specified');
    await page.locator('#sourceLanguage').selectOption({ label: 'Afaan Oromoo' });
    await page.locator('#language').selectOption({ label: 'English' });
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

    let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(stored[0].sourceLanguage, 'Afaan Oromoo');
    assert.equal(stored[0].language, 'English', 'source and content languages must remain independent');

    await page.reload();
    const reloadedStorage = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(reloadedStorage[0].sourceLanguage, 'Afaan Oromoo', 'source language must survive the browser reload in stored JSON');
    await page.locator('#savedList button[data-action="open"]').first().click();
    assert.equal(await page.locator('#sourceLanguage').inputValue(), 'Afaan Oromoo');
    assert.equal(await page.locator('#language').inputValue(), 'English');

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#exportBackupButton').click();
    const download = await downloadPromise;
    const backupPath = await download.path();
    const backup = fs.readFileSync(backupPath);

    const importedContext = await browser.newContext();
    const importedPage = await importedContext.newPage();
    importedPage.on('dialog', dialog => dialog.accept());
    await importedPage.goto(baseUrl + '/index.html');
    await importedPage.locator('#importFile').setInputFiles({
      name: 'source-language-roundtrip.json',
      mimeType: 'application/json',
      buffer: backup
    });
    await importedPage.waitForFunction(() => {
      const value = localStorage.getItem('sem_teacher_plans_mvp_v1');
      return value && JSON.parse(value).some(plan => plan.id === 'legacy-plan-1');
    });
    const roundTrip = await importedPage.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    assert.equal(roundTrip[0].sourceLanguage, 'Afaan Oromoo');
    assert.equal(roundTrip[0].language, 'English');
    await importedContext.close();
    await context.close();
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('legacy backup without sourceLanguage imports with an empty not-specified value', async () => {
  const server = staticServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await page.locator('#importFile').setInputFiles({
      name: 'legacy-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([{
        id: 'legacy-import-1',
        title: 'Imported legacy plan',
        objectives: 'Learners explain the idea.',
        duration: '40',
        language: 'Amharic',
        status: 'Draft'
      }]))
    });
    await page.waitForFunction(() => {
      const value = localStorage.getItem('sem_teacher_plans_mvp_v1');
      return value && JSON.parse(value).some(plan => plan.id === 'legacy-import-1');
    });
    const imported = await page.evaluate(() => JSON.parse(localStorage.getItem('sem_teacher_plans_mvp_v1')));
    const plan = imported.find(item => item.id === 'legacy-import-1');
    assert.equal(plan.sourceLanguage, '');
    assert.equal(plan.language, 'Amharic');
    await page.locator('#savedList button[data-action="open"]').first().click();
    assert.equal(await page.locator('#sourceLanguage').inputValue(), '');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('unsupported source-language backup is rejected without changing existing plans', async () => {
  const server = staticServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('sem_teacher_plans_mvp_v1', JSON.stringify([{
        id: 'preserve-this-plan',
        title: 'Existing saved plan',
        objectives: 'Learners explain the concept.',
        duration: '40',
        language: 'English',
        sourceLanguage: '',
        status: 'Draft'
      }]));
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    const before = await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1'));
    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({
      name: 'unsupported-source-language.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify([{
        id: 'invalid-import',
        title: 'Invalid source language',
        objectives: 'Learners compare ideas.',
        duration: '40',
        language: 'English',
        sourceLanguage: 'Klingon',
        status: 'Draft'
      }]))
    });
    const dialog = await dialogPromise;
    assert.match(dialog.message(), /invalid source material language/i);
    await dialog.accept();
    const after = await page.evaluate(() => localStorage.getItem('sem_teacher_plans_mvp_v1'));
    assert.equal(after, before, 'invalid backup must not alter existing saved plans');
    await context.close();
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
