'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const resolver = require('../interface-locale-resolver.cjs');
const preference = require('../interface-locale-preference.cjs');
const facade = require('../interface-locale-browser.js');

test('CommonJS facade delegates every behavior to the shared modules', () => {
  assert.equal(facade.normalizeLocale, resolver.normalizeInterfaceLocale);
  assert.equal(facade.createResolver, resolver.createInterfaceLocaleResolver);
  assert.equal(facade.readPreference, preference.readInterfaceLocalePreference);
  assert.equal(facade.writePreference, preference.writeInterfaceLocalePreference);
  assert.equal(facade.PREFERENCE_KEY, 'sem_interface_locale_v1');
  assert.deepEqual(Array.from(facade.SUPPORTED_LOCALES), ['en', 'om', 'am', 'ti']);
});

test('browser scripts expose the same shared functions and preserve Unicode fallback', () => {
  const context = vm.createContext({});
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['interface-locale-resolver.cjs', 'interface-locale-preference.cjs', 'interface-locale-browser.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  const api = context.SEMInterfaceLocale;
  assert.equal(api.normalizeLocale, context.SEMInterfaceLocaleResolver.normalizeInterfaceLocale);
  assert.equal(api.readPreference, context.SEMInterfaceLocalePreference.readInterfaceLocalePreference);
  const translator = api.createResolver({
    en: { save: 'Save', cancel: 'Cancel' },
    om: { save: "Olkaa'i" },
    am: { save: 'አስቀምጥ' },
    ti: { save: 'ኣቐምጥ' }
  });
  assert.equal(translator.translate('om-ET', 'save'), "Olkaa'i");
  assert.equal(translator.translate('am', 'save'), 'አስቀምጥ');
  assert.equal(translator.translate('ti-ER', 'save'), 'ኣቐምጥ');
  assert.equal(translator.translate('om', 'cancel'), 'Cancel');
});

test('browser facade rejects a missing shared-module load order', () => {
  const context = vm.createContext({});
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'interface-locale-browser.js'), 'utf8');
  assert.throws(() => vm.runInContext(source, context), /Load the shared interface locale resolver and preference modules first/);
});

test('preference helper uses only its own key and handles invalid values and storage failures', () => {
  const calls = [];
  const storage = {
    getItem(key) { calls.push(['get', key]); return 'OM-ET'; },
    setItem(key, value) { calls.push(['set', key, value]); }
  };
  assert.equal(facade.readPreference(storage).locale, 'om');
  assert.equal(facade.writePreference(storage, 'ti'), true);
  assert.equal(facade.writePreference(storage, 'fr'), false);
  assert.deepEqual(calls, [['get', 'sem_interface_locale_v1'], ['set', 'sem_interface_locale_v1', 'ti']]);
  assert.deepEqual(facade.readPreference({ getItem() { throw new Error('blocked'); } }), {
    locale: 'en', storageAvailable: false, usedFallback: true
  });
  assert.equal(facade.writePreference({ setItem() { throw new Error('quota'); } }, 'am'), false);
});
