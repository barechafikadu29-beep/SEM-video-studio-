'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const PLAN_KEY = 'sem_teacher_plans_mvp_v1';
const LOCALE_KEY = 'sem_teacher_locale_v1';
let server, browser, baseUrl;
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
test('interface locale stays separate from lesson language and teacher-authored content', async () => {
  const context = await browser.newContext(), page = await context.newPage();
  try {
    await page.goto(baseUrl + '/index.html');
    const selector = page.locator('#interfaceLocale');
    await selector.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#localeStatus')?.textContent.includes('Interface language: English.'));
    assert.equal(await selector.inputValue(), 'en');
    await page.locator('#title').fill('Afaan Oromoo fractions lesson');
    await page.locator('#objectives').fill('Barattoonni waa baratu');
    await page.locator('#language').selectOption({ label: 'Afaan Oromoo' });
    await page.locator('#sourceLanguage').selectOption({ label: 'Amharic' });
    await selector.selectOption('om');
    await page.locator('#localeStatus').waitFor();
    assert.match(await page.locator('#localeStatus').innerText(), /pending human review/i);
    assert.equal(await page.locator('html').getAttribute('lang'), 'en', 'document language must match the English fallback actually shown');
    assert.equal(await page.locator('label[for="title"]').innerText(), 'Plan title');
    assert.equal(await page.locator('#title').inputValue(), 'Afaan Oromoo fractions lesson');
    assert.equal(await page.locator('#objectives').inputValue(), 'Barattoonni waa baratu');
    assert.equal(await page.locator('#language').inputValue(), 'Afaan Oromoo');
    assert.equal(await page.evaluate(k => localStorage.getItem(k), LOCALE_KEY), 'om');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const saved = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), PLAN_KEY);
    assert.equal(saved[0].title, 'Afaan Oromoo fractions lesson');
    assert.equal(saved[0].objectives, 'Barattoonni waa baratu');
    assert.equal(saved[0].language, 'Afaan Oromoo');
    assert.equal(saved[0].sourceLanguage, 'Amharic', 'interface locale changes must not mutate source-language metadata');
    await page.reload();
    await selector.waitFor({ state: 'visible' });
    assert.equal(await selector.inputValue(), 'om');
    await page.locator('#savedList button[data-action="open"]').first().click();
    assert.equal(await page.locator('#title').inputValue(), 'Afaan Oromoo fractions lesson');
    assert.equal(await page.locator('#objectives').inputValue(), 'Barattoonni waa baratu');
    assert.equal(await page.locator('#sourceLanguage').inputValue(), 'Amharic');
  } finally { await context.close(); }
});
test('locale preference storage errors do not block lesson-plan storage', async () => {
  const context = await browser.newContext(), page = await context.newPage();
  try {
    await page.addInitScript(key => {
      const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
      Storage.prototype.getItem = function(name) { if (name === key) throw new DOMException('Denied', 'SecurityError'); return get.call(this, name); };
      Storage.prototype.setItem = function(name, value) { if (name === key) throw new DOMException('Denied', 'SecurityError'); return set.call(this, name, value); };
    }, LOCALE_KEY);
    await page.goto(baseUrl + '/index.html');
    const selector = page.locator('#interfaceLocale');
    await selector.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#localeStatus')?.textContent.includes('Interface language: English.'));
    assert.equal(await selector.inputValue(), 'en');
    await selector.selectOption('am');
    assert.match(await page.locator('#localeStatus').innerText(), /pending human review/i);
    assert.match(await page.locator('#localeStatus').innerText(), /could not save it/i, 'tell the teacher that this preference lasts only for the current page session');
    await page.locator('#title').fill('Storage isolation test');
    await page.locator('#objectives').fill('Explain a concept.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const saved = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), PLAN_KEY);
    assert.equal(saved[0].title, 'Storage isolation test');
  } finally { await context.close(); }
});

test('an inaccessible localStorage property does not prevent the locale selector from loading', async () => {
  const context = await browser.newContext(), page = await context.newPage();
  try {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('Storage access denied', 'SecurityError'); }
      });
    });
    await page.goto(baseUrl + '/index.html');
    await page.locator('#interfaceLocale').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#localeStatus')?.textContent.includes('Interface language: English.'));
    assert.equal(await page.locator('#interfaceLocale').inputValue(), 'en');
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  } finally { await context.close(); }
});


test('missing locale resources keep the English interface fallback and preserve lesson fields', async () => {
  const context = await browser.newContext(), page = await context.newPage();
  try {
    await page.route('**/locales/om.json', route => route.abort());
    await page.goto(baseUrl + '/index.html');
    const selector = page.locator('#interfaceLocale');
    await selector.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#localeStatus')?.textContent.includes('Interface language: English.'));
    await page.locator('#title').fill('Lesson title remains unchanged');
    await page.locator('#objectives').fill('Barattoonni waa baratu');
    await page.locator('#language').selectOption({ label: 'Afaan Oromoo' });
    await page.locator('#sourceLanguage').selectOption({ label: 'Amharic' });

    await selector.selectOption('om');
    await page.waitForFunction(() => document.querySelector('#localeStatus')?.textContent.includes('pending human review'));
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.equal(await page.locator('label[for="title"]').innerText(), 'Plan title');
    assert.equal(await page.locator('#title').inputValue(), 'Lesson title remains unchanged');
    assert.equal(await page.locator('#objectives').inputValue(), 'Barattoonni waa baratu');
    assert.equal(await page.locator('#language').inputValue(), 'Afaan Oromoo');
    assert.equal(await page.locator('#sourceLanguage').inputValue(), 'Amharic');

    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).click();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAN_KEY);
    assert.equal(saved[0].title, 'Lesson title remains unchanged');
    assert.equal(saved[0].objectives, 'Barattoonni waa baratu');
    assert.equal(saved[0].language, 'Afaan Oromoo');
    assert.equal(saved[0].sourceLanguage, 'Amharic');
  } finally { await context.close(); }
});

test('every marked interface label has an English source message', async () => {
  const context = await browser.newContext(), page = await context.newPage();
  try {
    await page.goto(baseUrl + '/index.html');
    await page.locator('#interfaceLocale').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#localeStatus')?.textContent.includes('Interface language: English.'));
    const missing = await page.evaluate(async () => {
      const resource = await (await fetch('locales/en.json')).json();
      const keys = [...document.querySelectorAll('[data-sem-i18n]')].map(node => node.getAttribute('data-sem-i18n'));
      return keys.filter(key => typeof resource.messages[key] !== 'string');
    });
    assert.deepEqual(missing, [], 'all marked interface strings must have English source text');
  } finally { await context.close(); }
});
