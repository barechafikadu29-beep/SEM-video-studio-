'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');

function source(name) {
  return fs.readFileSync(path.join(root, name), 'utf8');
}

test('browser facade delegates to shared resolver and preference APIs', () => {
  const context = vm.createContext({});
  vm.runInContext(source('interface-locale-resolver.cjs'), context);
  vm.runInContext(source('interface-locale-preference.cjs'), context);
  vm.runInContext(source('interface-locale-browser.js'), context);

  const facade = context.SEMInterfaceLocale;
  const resolver = context.SEMInterfaceLocaleResolver;
  const preference = context.SEMInterfaceLocalePreference;

  assert.equal(facade.normalizeLocale, resolver.normalizeInterfaceLocale);
  assert.equal(facade.createResolver, resolver.createInterfaceLocaleResolver);
  assert.equal(facade.readPreference, preference.readInterfaceLocalePreference);
  assert.equal(facade.writePreference, preference.writeInterfaceLocalePreference);
  assert.equal(facade.PREFERENCE_KEY, 'sem_interface_locale_v1');
  assert.deepEqual(Array.from(facade.SUPPORTED_LOCALES), ['en', 'om', 'am', 'ti']);

  const dictionaries = {
    en: { save: 'Save' },
    om: { save: "Olkaa'i" },
    am: { save: 'አስቀምጥ' },
    ti: { save: 'ኣቐምጥ' }
  };
  const translator = facade.createResolver(dictionaries);
  assert.equal(translator.translate('om-ET', 'save'), "Olkaa'i");
  assert.equal(translator.translate('am', 'save'), 'አስቀምጥ');
  assert.equal(translator.translate('fr', 'save'), 'Save');
});

test('browser facade rejects missing shared-module load order', () => {
  const context = vm.createContext({});
  assert.throws(
    () => vm.runInContext(source('interface-locale-browser.js'), context),
    /Load the shared interface locale resolver and preference modules first/
  );
});

test('CommonJS facade exposes the same shared functions', () => {
  const facade = require('../interface-locale-browser.js');
  const resolver = require('../interface-locale-resolver.cjs');
  const preference = require('../interface-locale-preference.cjs');
  assert.equal(facade.normalizeLocale, resolver.normalizeInterfaceLocale);
  assert.equal(facade.createResolver, resolver.createInterfaceLocaleResolver);
  assert.equal(facade.readPreference, preference.readInterfaceLocalePreference);
  assert.equal(facade.writePreference, preference.writeInterfaceLocalePreference);
});
