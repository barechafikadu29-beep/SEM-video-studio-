'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const scripts = ['interface-locale-resolver.cjs', 'interface-locale-preference.cjs', 'interface-locale-browser.js'].map(name => path.join(root, name));
const LESSON_KEY = 'sem_teacher_plans_mvp_v1';
const PREFERENCE_KEY = 'sem_interface_locale_v1';
let server, browser, baseUrl;
function startStaticServer() {
  return http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const filePath = path.resolve(root, '.' + pathname);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) return res.writeHead(403).end('Forbidden');
    fs.readFile(filePath, (error, data) => {
      if (error) return res.writeHead(404).end('Not found');
      res.writeHead(200, { 'content-type': /\.(cjs|js)$/.test(filePath) ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(data);
    });
  });
}
async function loadModules(page) {
  for (const script of scripts) {
    const url = baseUrl + '/' + path.basename(script);
    const response = await page.request.get(url);
    assert.equal(response.headers()['content-type']?.split(';')[0], 'text/javascript', 'shared module must be served with a JavaScript MIME type');
    assert.equal(response.headers()['x-content-type-options'], 'nosniff', 'shared module response must prevent MIME sniffing');
    await page.addScriptTag({ url });
  }
}
async function newPage() {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(baseUrl + '/index.html');
  await loadModules(page);
  return { context, page };
}
test.before(async () => {
  server = startStaticServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true });
});
test.after(async () => { if (browser) await browser.close(); if (server) await new Promise(resolve => server.close(resolve)); });

test('Chromium loads shared modules, persists interface locale, and preserves lesson language and data', async () => {
  const { context, page } = await newPage();
  try {
    const lessonValue = JSON.stringify([{ id: 'synthetic-1', title: 'Barnoota', language: 'Afaan Oromoo' }]);
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: LESSON_KEY, value: lessonValue });
    const result = await page.evaluate(() => {
      const api = window.SEMInterfaceLocale;
      const translator = api.createResolver({
        en: { save: 'Save', cancel: 'Cancel' }, om: { save: "Olkaa'i" },
        am: { save: 'አስቀምጥ' }, ti: { save: 'ኣቐምጥ' }
      });
      return {
        loaded: !!api, normalized: api.normalizeLocale('om-ET'),
        oromo: translator.translate('om', 'save'), amharic: translator.translate('am', 'save'),
        tigrinya: translator.translate('ti', 'save'), fallback: translator.translate('om', 'cancel'),
        saved: api.writePreference(localStorage, 'OM-ET'),
        lesson: localStorage.getItem('sem_teacher_plans_mvp_v1')
      };
    });
    assert.deepEqual(result, {
      loaded: true, normalized: 'om', oromo: "Olkaa'i", amharic: 'አስቀምጥ',
      tigrinya: 'ኣቐምጥ', fallback: 'Cancel', saved: true, lesson: lessonValue
    });
    await page.reload();
    await loadModules(page);
    const after = await page.evaluate(() => ({
      preference: window.SEMInterfaceLocale.readPreference(localStorage),
      lesson: localStorage.getItem('sem_teacher_plans_mvp_v1'),
      workingLanguage: document.querySelector('#language').value
    }));
    assert.deepEqual(after, {
      preference: { locale: 'om', storageAvailable: true, usedFallback: false },
      lesson: lessonValue, workingLanguage: 'English'
    });
  } finally { await context.close(); }
});

test('Chromium storage failures and invalid writes never touch lesson-plan storage', async () => {
  const { context, page } = await newPage();
  try {
    const outcome = await page.evaluate(() => {
      const calls = [];
      const failing = {
        getItem(key) { calls.push(['get', key]); throw new DOMException('blocked', 'SecurityError'); },
        setItem(key, value) { calls.push(['set', key, value]); throw new DOMException('quota', 'QuotaExceededError'); }
      };
      const api = window.SEMInterfaceLocale;
      const read = api.readPreference(failing);
      const write = api.writePreference(failing, 'ti');
      const invalid = api.writePreference({ setItem(key, value) { calls.push(['invalid', key, value]); } }, 'fr');
      return { read, write, invalid, calls, key: api.PREFERENCE_KEY };
    });
    assert.deepEqual(outcome.read, { locale: 'en', storageAvailable: false, usedFallback: true });
    assert.equal(outcome.write, false);
    assert.equal(outcome.invalid, false);
    assert.deepEqual(outcome.calls, [['get', PREFERENCE_KEY], ['set', PREFERENCE_KEY, 'ti']]);
    assert.ok(outcome.calls.every(call => call[1] === outcome.key));
  } finally { await context.close(); }
});

test('locale modules add no focus stops and preserve the Teacher Assistant keyboard order', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(baseUrl + '/index.html');
    const before = await page.locator('button:visible, input:visible, select:visible, textarea:visible, a[href]:visible, [tabindex]:not([tabindex="-1"]):visible').evaluateAll(nodes =>
      nodes.filter(node => !node.disabled).map(node => ({
        tag: node.tagName,
        id: node.id,
        text: (node.innerText || node.getAttribute('aria-label') || '').trim()
      }))
    );
    await loadModules(page);
    const apiState = await page.evaluate(() => {
      const api = window.SEMInterfaceLocale;
      const writeSucceeded = api.writePreference(localStorage, 'am');
      return {
        writeSucceeded,
        preference: api.readPreference(localStorage).locale,
        workingLanguage: document.querySelector('#language').value,
        visibleLocaleControls: [...document.querySelectorAll('select,button,input')].filter(node =>
          node.getClientRects().length && /interface language|display language/i.test(
            (node.labels?.[0]?.textContent || '') + ' ' + (node.getAttribute('aria-label') || '')
          )
        ).length
      };
    });
    const after = await page.locator('button:visible, input:visible, select:visible, textarea:visible, a[href]:visible, [tabindex]:not([tabindex="-1"]):visible').evaluateAll(nodes =>
      nodes.filter(node => !node.disabled).map(node => ({
        tag: node.tagName,
        id: node.id,
        text: (node.innerText || node.getAttribute('aria-label') || '').trim()
      }))
    );
    assert.deepEqual(after, before, 'loading locale infrastructure must not add or reorder keyboard stops');
    assert.deepEqual(apiState, {
      writeSucceeded: true,
      preference: 'am',
      workingLanguage: 'English',
      visibleLocaleControls: 0
    });
    await page.locator('#title').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'language');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'curriculum');
    await page.locator('#title').fill('Keyboard-safe locale infrastructure');
    await page.locator('#objectives').fill('Explain a concept in their own words.');
    await page.getByRole('button', { name: 'Save lesson plan', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.locator('#savedList button[data-action="open"]').first().waitFor();
    assert.match(await page.locator('#savedList').innerText(), /Keyboard-safe locale infrastructure/);
  } finally {
    await context.close();
  }
});
