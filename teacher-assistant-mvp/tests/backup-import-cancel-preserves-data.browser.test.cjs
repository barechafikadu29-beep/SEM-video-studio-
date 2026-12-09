'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8' : file.endsWith('.json') ? 'application/json; charset=utf-8' : file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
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
test('cancelling a valid backup import preserves saved lessons byte-for-byte', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(baseUrl + '/index.html');
    await page.locator('#title').fill('Teacher lesson before cancellation');
    await page.locator('#objectives').fill('Explain the central concept.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    await page.locator('#savedList button[data-action="open"]').waitFor();
    const savedBefore = await page.evaluate(key => localStorage.getItem(key), PLAN_KEY);
    assert.ok(savedBefore, 'the original lesson must be saved before import cancellation');
    const backup = [{ id: 'cancelled-import-must-not-appear', title: 'Lesson that must not be imported', objectives: 'Compare two examples.', duration: '40', language: 'English', sourceLanguage: 'Afaan Oromoo', status: 'Draft' }];
    const confirmationPromise = page.waitForEvent('dialog');
    await page.locator('#importFile').setInputFiles({ name: 'cancel-this-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup), 'utf8') });
    const confirmation = await confirmationPromise;
    assert.equal(confirmation.type(), 'confirm');
    assert.match(confirmation.message(), /Merge 1 validated lesson plans/i);
    await confirmation.dismiss();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAN_KEY), savedBefore, 'cancelling must not write or normalize existing storage');
    assert.match(await page.locator('#savedList').innerText(), /Teacher lesson before cancellation/);
    assert.doesNotMatch(await page.locator('#savedList').innerText(), /Lesson that must not be imported/);
    assert.equal(await page.locator('#importFile').inputValue(), '', 'the file input must reset after cancellation');
    assert.deepEqual(pageErrors, []);
  } finally { await context.close(); }
});
