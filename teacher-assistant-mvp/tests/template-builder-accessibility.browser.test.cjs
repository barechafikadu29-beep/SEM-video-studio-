'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
let server;
let browser;
let baseUrl;

function startStaticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const filePath = path.resolve(root, '.' + pathname);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.writeHead(404).end('Not found');
        return;
      }
      const type = filePath.endsWith('.html') ? 'text/html; charset=utf-8'
        : filePath.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    });
  });
}

test.before(async () => {
  server = startStaticServer();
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

test('keyboard users can review, reorder, remove, add and reopen template sections without losing focus', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(baseUrl + '/template-builder.html');
    await page.locator('#permission').check();
    await page.locator('#sampleBtn').click();
    await page.locator('#reviewCard').waitFor({ state: 'visible' });

    assert.equal(await page.evaluate(() => document.activeElement.id), 'detectedTitle');

    const labelsAreAssociated = await page.locator('#fieldList label').evaluateAll(labels =>
      labels.every(label => label.htmlFor && document.getElementById(label.htmlFor))
    );
    assert.equal(labelsAreAssociated, true, 'every generated label must reference a real control');

    await page.locator('#section-label-1').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'section-type-1');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'section-required-1');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'section-up-1');
    await page.keyboard.press('Enter');

    assert.equal(await page.evaluate(() => document.activeElement.id), 'section-label-0');
    assert.equal(await page.locator('#section-label-0').inputValue(), 'Grade and section');

    await page.getByRole('button', { name: 'Remove Grade and section', exact: true }).click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'section-label-0');
    assert.equal(await page.locator('#section-label-0').inputValue(), 'Date');

    await page.getByRole('button', { name: '＋ Add section', exact: true }).click();
    const lastIndex = await page.locator('#fieldList input[id^="section-label-"]').count() - 1;
    assert.equal(await page.evaluate(() => document.activeElement.id), 'section-label-' + lastIndex);

    await page.locator('#detectedTitle').fill('Accessible sample template');
    await page.locator('#confirmBtn').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'answer-0');

    await page.locator('#answer-0').fill('Synthetic lesson content');
    // The sample format marks several fields required; complete every required
    // field so the browser test exercises save/reopen rather than native validation.
    await page.locator('#dynamicForm [required]').evaluateAll(elements => {
      elements.forEach((element, index) => {
        if (element.id === 'answer-0') return;
        if (element.type === 'checkbox') element.checked = true;
        else element.value = 'Synthetic required value ' + index;
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
    await page.getByRole('button', { name: 'Save plan in this browser', exact: true }).click();
    await page.getByRole('button', { name: 'Open plan', exact: true }).first().click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'answer-0');
    assert.equal(await page.locator('#answer-0').inputValue(), 'Synthetic lesson content');
  } finally {
    await context.close();
  }
});
