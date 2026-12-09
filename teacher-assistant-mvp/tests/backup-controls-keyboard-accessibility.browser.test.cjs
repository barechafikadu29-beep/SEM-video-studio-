'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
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
    fs.readFile(file).then(data => {
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8' : file.endsWith('.json') ? 'application/json' : file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    }).catch(() => res.writeHead(404).end('Not found'));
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
test('teacher backup export and import controls work with keyboard only', async () => {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(baseUrl + '/index.html');
    await page.keyboard.press('Tab');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /New plan/,
      'the first header action should be reachable from the keyboard');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'exportBackupButton',
      'Export backup must follow New plan in the header tab order');

    await page.locator('#title').fill('Keyboard backup source lesson');
    await page.locator('#objectives').fill('Explain the key idea.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#savedList button[data-action="open"]').waitFor();

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#exportBackupButton').focus();
    await page.keyboard.press('Enter');
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'SEM-lesson-plans-backup.json');
    const exported = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    assert.equal(exported.length, 1);
    assert.equal(exported[0].title, 'Keyboard backup source lesson');

    const importBackup = [{
      id: 'keyboard-imported-plan',
      title: 'Keyboard imported lesson',
      objectives: 'Compare two ideas.',
      duration: '40',
      language: 'English',
      sourceLanguage: 'Tigrigna',
      status: 'Draft'
    }];
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('#importBackupButton').focus();
    await page.keyboard.press('Enter');
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'keyboard-import.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(importBackup), 'utf8')
    });
    const confirmPromise = page.waitForEvent('dialog');
    // File selection is asynchronous; wait for the app's confirmation prompt.
    const confirmation = await confirmPromise;
    assert.equal(confirmation.type(), 'confirm');
    await confirmation.accept();
    const successPromise = page.waitForEvent('dialog');
    // The success alert follows the confirmation acceptance.
    const success = await successPromise;
    assert.equal(success.type(), 'alert');
    await success.accept();

    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.deepEqual(new Set(saved.map(plan => plan.title)), new Set([
      'Keyboard backup source lesson', 'Keyboard imported lesson'
    ]));
    assert.equal(saved.find(plan => plan.title === 'Keyboard imported lesson').sourceLanguage, 'Tigrigna');
    assert.deepEqual(pageErrors, []);
  } finally { await context.close(); }
});
