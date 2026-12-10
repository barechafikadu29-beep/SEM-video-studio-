'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourcePath = path.join(__dirname, '..', 'interface-locale-browser.js');
const source = fs.readFileSync(sourcePath, 'utf8');

function loadBrowserApi(storage) {
  const context = vm.createContext({ localStorage: storage });
  vm.runInContext(source, context, { filename: 'interface-locale-browser.js' });
  return context.SEMInterfaceLocale;
}

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const calls = [];
  return {
    values,
    calls,
    getItem(key) { calls.push(['getItem', key]); return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { calls.push(['setItem', key, String(value)]); values.set(key, String(value)); }
  };
}

test('loads as a browser global without CommonJS or DOM dependencies', () => {
  const api = loadBrowserApi(memoryStorage());
  assert.equal(typeof api.createResolver, 'function');
  assert.equal(api.PREFERENCE_KEY, 'sem_interface_locale_v1');
  assert.deepEqual(Array.from(api.SUPPORTED_LOCALES), ['en', 'om', 'am', 'ti']);
});

test('normalizes regional tags and falls back per key to English', () => {
  const api = loadBrowserApi(memoryStorage());
  const resolver = api.createResolver({
    en: { save: 'Save', cancel: 'Cancel' },
    om: { save: "Olkaa'i" },
    am: { save: 'አስቀምጥ' },
    ti: { save: 'ኣቐምጥ' }
  });
  assert.equal(resolver.resolveLocale('om-ET'), 'om');
  assert.equal(resolver.resolveLocale('AM_et'), 'am');
  assert.equal(resolver.translate('om', 'save'), "Olkaa'i");
  assert.equal(resolver.translate('om', 'cancel'), 'Cancel');
  assert.equal(resolver.translate('ti-ER', 'save'), 'ኣቐምጥ');
  assert.equal(resolver.translate('fr', 'save'), 'Save');
});

test('preference reads and writes only its dedicated key', () => {
  const storage = memoryStorage({ sem_teacher_plans_mvp_v1: '{"existing":"lesson-data"}' });
  const api = loadBrowserApi(storage);
  assert.equal(api.writePreference(storage, 'OM-ET'), true);
  assert.deepEqual(storage.calls, [['setItem', 'sem_interface_locale_v1', 'om']]);
  assert.equal(api.readPreference(storage).locale, 'om');
  assert.deepEqual(storage.calls.slice(1), [['getItem', 'sem_interface_locale_v1']]);
  assert.equal(storage.values.get('sem_teacher_plans_mvp_v1'), '{"existing":"lesson-data"}');
});

test('missing, malformed and unsupported preferences safely use English', () => {
  const api = loadBrowserApi(memoryStorage());
  for (const value of [null, '', 'fr-FR', 'invalid_tag_123', 42, { locale: 'om' }]) {
    const storage = memoryStorage({ sem_interface_locale_v1: value });
    assert.equal(api.readPreference(storage).locale, 'en');
    assert.equal(api.readPreference(storage).usedFallback, true);
  }
  assert.equal(api.writePreference(memoryStorage(), 'fr'), false);
});

test('storage read and write exceptions do not escape the adapter', () => {
  const api = loadBrowserApi({});
  const readFailure = api.readPreference({ getItem() { throw new Error('blocked'); } });
  assert.equal(readFailure.locale, 'en');
  assert.equal(readFailure.storageAvailable, false);
  assert.equal(api.writePreference({ setItem() { throw new Error('quota'); } }, 'am'), false);
});

test('does not alter the Teacher Assistant lesson-language field or plan storage', () => {
  const lesson = { language: 'Afaan Oromoo', title: 'Barnoota' };
  const serializedBefore = JSON.stringify(lesson);
  const storage = memoryStorage({ sem_teacher_plans_mvp_v1: serializedBefore });
  const api = loadBrowserApi(storage);
  api.writePreference(storage, 'ti');
  api.readPreference(storage);
  assert.equal(storage.values.get('sem_teacher_plans_mvp_v1'), serializedBefore);
  assert.equal(JSON.stringify(lesson), serializedBefore);
  assert.equal(storage.calls.every(call => call[1] === 'sem_interface_locale_v1'), true);
});
