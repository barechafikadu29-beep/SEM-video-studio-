'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const PLAN_KEY = 'sem_teacher_plans_mvp_v1';
const cases = [
  { locale: 'en', language: 'English', title: 'English lesson — fractions', objective: 'Learners compare two fractions.' },
  { locale: 'om', language: 'Afaan Oromoo', title: 'Barnoota Afaan Oromoo — lakkoofsa', objective: 'Barattoonni lakkoofsota wal bira qabu.' },
  { locale: 'am', language: 'Amharic', title: 'የክፍልፋይ ትምህርት', objective: 'ተማሪዎች ክፍልፋዮችን ያወዳድራሉ።' },
  { locale: 'ti', language: 'Tigrigna', title: 'ትምህርቲ ክፋላት', objective: 'ተማሃሮ ክፋላት የወዳድሩ።' }
];

let server;
let browser;
let baseUrl;

function staticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : file.endsWith('.json') ? 'application/json; charset=utf-8'
        : file.endsWith('.html') ? 'text/html; charset=utf-8'
        : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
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

test('preserves English, Afaan Oromoo, Amharic and Tigrigna content through reload and backup round-trip', async () => {
  for (const item of cases) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    try {
      await page.goto(baseUrl + '/index.html');
      const locale = page.locator('#interfaceLocale');
      await locale.waitFor({ state: 'visible' });
      await locale.selectOption(item.locale);
      await page.waitForFunction(
        expected => document.querySelector('#interfaceLocale')?.value === expected &&
          document.querySelector('#localeStatus')?.textContent.length > 0,
        item.locale
      );
      if (item.locale !== 'en') {
        assert.match(await page.locator('#localeStatus').innerText(), /pending human review/i);
        assert.equal(await page.locator('html').getAttribute('lang'), 'en',
          'document language must reflect the English fallback actually displayed');
      }

      await page.locator('#title').fill(item.title);
      await page.locator('#objectives').fill(item.objective);
      await page.locator('#language').selectOption({ label: item.language });
      await page.locator('#sourceLanguage').selectOption({ label: item.language });
      await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();

      let saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
      assert.equal(saved.length, 1, item.locale + ': one plan saved');
      assert.equal(saved[0].title, item.title, item.locale + ': title preserved in storage');
      assert.equal(saved[0].objectives, item.objective, item.locale + ': objective preserved in storage');
      assert.equal(saved[0].language, item.language);
      assert.equal(saved[0].sourceLanguage, item.language);

      await page.reload();
      await locale.waitFor({ state: 'visible' });
      assert.equal(await locale.inputValue(), item.locale, item.locale + ': interface preference restored');
      await page.locator('#savedList button[data-action="open"]').first().click();
      assert.equal(await page.locator('#title').inputValue(), item.title);
      assert.equal(await page.locator('#objectives').inputValue(), item.objective);
      assert.equal(await page.locator('#language').inputValue(), item.language);
      assert.equal(await page.locator('#sourceLanguage').inputValue(), item.language);

      const downloadPromise = page.waitForEvent('download');
      await page.locator('#exportBackupButton').click();
      const download = await downloadPromise;
      const backupPath = await download.path();
      const backupBytes = fs.readFileSync(backupPath);
      const backup = JSON.parse(backupBytes.toString('utf8'));
      assert.equal(backup[0].title, item.title, item.locale + ': exported backup preserves Unicode title');
      assert.equal(backup[0].objectives, item.objective, item.locale + ': exported backup preserves Unicode objective');

      await page.evaluate(key => localStorage.removeItem(key), PLAN_KEY);
      await page.reload();
      await page.locator('#savedList').waitFor();
      assert.match(await page.locator('#savedList').innerText(), /Your saved plans will appear here/);
      await page.locator('#importFile').setInputFiles({
        name: 'SEM-unicode-round-trip.json',
        mimeType: 'application/json',
        buffer: backupBytes
      });
      await page.locator('#savedList button[data-action="open"]').waitFor();
      saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
      assert.equal(saved.length, 1, item.locale + ': backup re-imported');
      assert.equal(saved[0].title, item.title);
      assert.equal(saved[0].objectives, item.objective);
      await page.locator('#savedList button[data-action="open"]').first().click();
      assert.equal(await page.locator('#title').inputValue(), item.title);
      assert.equal(await page.locator('#objectives').inputValue(), item.objective);
    } finally {
      await context.close();
    }
  }
});
