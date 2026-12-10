'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const adapterPath = path.join(root, 'interface-locale-browser.js');
const LESSON_KEY = 'sem_teacher_plans_mvp_v1';
const PREFERENCE_KEY = 'sem_interface_locale_v1';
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
      if (error) return res.writeHead(404).end('Not found');
      res.writeHead(200, {
        'content-type': filePath.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      });
      res.end(data);
    });
  });
}

async function newPage() {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(baseUrl + '/index.html');
  await page.addScriptTag({ path: adapterPath });
  return { context, page };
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

test('Chromium loads the browser global and persists the isolated locale preference after reload', async () => {
  const { context, page } = await newPage();
  try {
    const initialLessonValue = JSON.stringify([{ id: 'synthetic-1', title: 'Barnoota', language: 'Afaan Oromoo' }]);
    await page.evaluate(({ lessonKey, lessonValue }) => localStorage.setItem(lessonKey, lessonValue), {
      lessonKey: LESSON_KEY, lessonValue: initialLessonValue
    });
    const result = await page.evaluate(() => {
      const api = window.SEMInterfaceLocale;
      const resources = {
        en: { save: 'Save', cancel: 'Cancel' },
        om: { save: "Olkaa'i" },
        am: { save: 'አስቀምጥ' },
        ti: { save: 'ኣቐምጥ' }
      };
      const resolver = api.createResolver(resources, 'en');
      return {
        globalPresent: !!api,
        regional: resolver.resolveLocale('om-ET'),
        translatedUnicode: resolver.translate('am', 'save'),
        englishFallback: resolver.translate('om', 'cancel'),
        saved: api.writePreference(localStorage, 'OM-ET'),
        lessonUnchanged: localStorage.getItem('sem_teacher_plans_mvp_v1') === JSON.stringify([{ id: 'synthetic-1', title: 'Barnoota', language: 'Afaan Oromoo' }])
      };
    });
    assert.deepEqual(result, {
      globalPresent: true,
      regional: 'om',
      translatedUnicode: 'አስቀምጥ',
      englishFallback: 'Cancel',
      saved: true,
      lessonUnchanged: true
    });

    await page.reload();
    await page.addScriptTag({ path: adapterPath });
    const afterReload = await page.evaluate(() => ({
      preference: window.SEMInterfaceLocale.readPreference(localStorage),
      lesson: localStorage.getItem('sem_teacher_plans_mvp_v1')
    }));
    assert.deepEqual(afterReload.preference, { locale: 'om', storageAvailable: true, usedFallback: false });
    assert.equal(afterReload.lesson, initialLessonValue);
    assert.equal(await page.locator('#language').inputValue(), 'English',
      'the existing lesson Working language selector remains independent');
  } finally {
    await context.close();
  }
});

test('Chromium storage exceptions fall back safely and never attempt lesson-key access', async () => {
  const { context, page } = await newPage();
  try {
    const outcome = await page.evaluate(preferenceKey => {
      const api = window.SEMInterfaceLocale;
      const calls = [];
      const failingStorage = {
        getItem(key) {
          calls.push(['get', key]);
          throw new DOMException('blocked', 'SecurityError');
        },
        setItem(key, value) {
          calls.push(['set', key, value]);
          throw new DOMException('quota', 'QuotaExceededError');
        }
      };
      const read = api.readPreference(failingStorage);
      const write = api.writePreference(failingStorage, 'ti');
      return { read, write, calls, expectedKey: preferenceKey };
    }, PREFERENCE_KEY);
    assert.deepEqual(outcome.read, { locale: 'en', storageAvailable: false, usedFallback: true });
    assert.equal(outcome.write, false);
    assert.deepEqual(outcome.calls, [['get', PREFERENCE_KEY], ['set', PREFERENCE_KEY, 'ti']]);
    assert.equal(outcome.calls.every(call => call[1] === outcome.expectedKey), true);
  } finally {
    await context.close();
  }
});
