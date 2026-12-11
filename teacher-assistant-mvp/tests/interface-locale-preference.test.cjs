'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  INTERFACE_LOCALE_PREFERENCE_KEY,
  SUPPORTED_INTERFACE_LOCALES,
  readInterfaceLocalePreference,
  writeInterfaceLocalePreference
} = require('../interface-locale-preference.cjs');

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const calls = [];
  return {
    calls,
    values,
    getItem(key) { calls.push(['getItem', key]); return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { calls.push(['setItem', key, value]); values.set(key, String(value)); }
  };
}

test('defines a separate interface preference key and supported locale allowlist', () => {
  assert.equal(INTERFACE_LOCALE_PREFERENCE_KEY, 'sem_interface_locale_v1');
  assert.deepEqual(SUPPORTED_INTERFACE_LOCALES, ['en', 'om', 'am', 'ti']);
});

test('defaults to English when no preference exists', () => {
  const storage = memoryStorage();
  assert.deepEqual(readInterfaceLocalePreference(storage), {
    locale: 'en', storageAvailable: true, usedFallback: true
  });
  assert.deepEqual(storage.calls, [['getItem', INTERFACE_LOCALE_PREFERENCE_KEY]]);
});

test('normalizes supported regional tags when reading', () => {
  for (const [stored, expected] of [['om-ET', 'om'], ['AM_et', 'am'], ['ti-ER', 'ti'], ['EN-us', 'en']]) {
    const storage = memoryStorage({ [INTERFACE_LOCALE_PREFERENCE_KEY]: stored });
    assert.equal(readInterfaceLocalePreference(storage).locale, expected);
  }
});

test('unsupported, malformed and non-string preferences fall back to English', () => {
  for (const stored of ['fr-FR', 'invalid_tag_123', '', null, 42, { locale: 'om' }]) {
    const storage = memoryStorage({ [INTERFACE_LOCALE_PREFERENCE_KEY]: stored });
    assert.equal(readInterfaceLocalePreference(storage).locale, 'en');
    assert.equal(readInterfaceLocalePreference(storage).usedFallback, true);
  }
});

test('storage read failure falls back without throwing', () => {
  const storage = { getItem() { throw new Error('blocked'); } };
  assert.deepEqual(readInterfaceLocalePreference(storage), {
    locale: 'en', storageAvailable: false, usedFallback: true
  });
});

test('writes each supported locale canonically to only the preference key', () => {
  for (const locale of SUPPORTED_INTERFACE_LOCALES) {
    const storage = memoryStorage({ sem_teacher_plans_mvp_v1: 'unchanged lesson data' });
    assert.equal(writeInterfaceLocalePreference(storage, locale.toUpperCase()), true);
    assert.deepEqual(storage.calls, [['setItem', INTERFACE_LOCALE_PREFERENCE_KEY, locale]]);
    assert.equal(storage.values.get('sem_teacher_plans_mvp_v1'), 'unchanged lesson data');
  }
});

test('invalid values are rejected without writing any storage key', () => {
  const storage = memoryStorage();
  assert.equal(writeInterfaceLocalePreference(storage, 'fr'), false);
  assert.equal(writeInterfaceLocalePreference(storage, null), false);
  assert.deepEqual(storage.calls, []);
});

test('storage write failure returns false without throwing', () => {
  const storage = { setItem() { throw new Error('quota'); } };
  assert.equal(writeInterfaceLocalePreference(storage, 'om'), false);
});

test('lesson plan storage is never read or written by the preference helpers', () => {
  const calls = [];
  const storage = {
    getItem(key) { calls.push(['get', key]); return 'am'; },
    setItem(key, value) { calls.push(['set', key, value]); }
  };
  readInterfaceLocalePreference(storage, 'sem_teacher_plans_mvp_v1');
  writeInterfaceLocalePreference(storage, 'ti', 'sem_teacher_plans_mvp_v1');
  assert.deepEqual(calls, [
    ['get', INTERFACE_LOCALE_PREFERENCE_KEY],
    ['set', INTERFACE_LOCALE_PREFERENCE_KEY, 'ti']
  ]);
  assert.equal(calls.some(call => call[1] === 'sem_teacher_plans_mvp_v1'), false);
});

test('browser global delegates normalization to the shared resolver', () => {
  const context = vm.createContext({});
  const resolverSource = fs.readFileSync(path.join(__dirname, '..', 'interface-locale-resolver.cjs'), 'utf8');
  const preferenceSource = fs.readFileSync(path.join(__dirname, '..', 'interface-locale-preference.cjs'), 'utf8');
  vm.runInContext(resolverSource, context);
  vm.runInContext(preferenceSource, context);
  const browserPreference = context.SEMInterfaceLocalePreference;
  assert.equal(typeof browserPreference.readInterfaceLocalePreference, 'function');
  assert.equal(browserPreference.readInterfaceLocalePreference(memoryStorage({
    sem_interface_locale_v1: 'om-ET'
  })).locale, 'om');
  assert.equal(browserPreference.writeInterfaceLocalePreference(memoryStorage(), 'TI-er'), true);
});

test('browser preference helper requires the shared resolver to be loaded first', () => {
  const context = vm.createContext({});
  const preferenceSource = fs.readFileSync(path.join(__dirname, '..', 'interface-locale-preference.cjs'), 'utf8');
  assert.throws(() => vm.runInContext(preferenceSource, context), /Load SEMInterfaceLocaleResolver/);
});
