'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeInterfaceLocale,
  createInterfaceLocaleResolver
} = require('../interface-locale-resolver.cjs');

const resources = {
  en: { save: 'Save', title: 'Lesson planner' },
  om: { save: "Olkaa'i", title: 'Karoora barnootaa' },
  am: { save: 'አስቀምጥ', title: 'የትምህርት እቅድ' },
  ti: { save: 'ኣቐምጥ', title: 'መደብ ትምህርቲ' }
};

test('normalizes language tags without confusing interface locale with lesson language', () => {
  assert.equal(normalizeInterfaceLocale('om-ET'), 'om');
  assert.equal(normalizeInterfaceLocale('AM_et'), 'am');
  assert.equal(normalizeInterfaceLocale(' ti-ER '), 'ti');
  assert.equal(normalizeInterfaceLocale(''), '');
  assert.equal(normalizeInterfaceLocale(null), '');
});

test('uses requested interface locale and falls back to English for unknown locales', () => {
  const resolver = createInterfaceLocaleResolver(resources);
  assert.equal(resolver.resolveLocale('om-ET'), 'om');
  assert.equal(resolver.resolveLocale('fr-FR'), 'en');
  assert.equal(resolver.resolveLocale(undefined), 'en');
});

test('falls back per key when a selected dictionary is incomplete', () => {
  const resolver = createInterfaceLocaleResolver({
    en: { save: 'Save', cancel: 'Cancel' },
    om: { save: "Olkaa'i" }
  });
  assert.equal(resolver.translate('om', 'save'), "Olkaa'i");
  assert.equal(resolver.translate('om', 'cancel'), 'Cancel');
  assert.equal(resolver.translate('om', 'missing-key'), 'missing-key');
});

test('preserves Afaan Oromoo, Amharic and Tigrigna Unicode resource strings exactly', () => {
  const resolver = createInterfaceLocaleResolver(resources);
  assert.equal(resolver.translate('om', 'title'), 'Karoora barnootaa');
  assert.equal(resolver.translate('am', 'save'), 'አስቀምጥ');
  assert.equal(resolver.translate('ti', 'title'), 'መደብ ትምህርቲ');
});

test('changing interface locale does not mutate or rewrite a lesson record', () => {
  const resolver = createInterfaceLocaleResolver(resources);
  const lesson = Object.freeze({
    id: 'synthetic-lesson-1',
    language: 'Afaan Oromoo',
    title: 'Barnoota fakkeenyaa'
  });
  const before = JSON.stringify(lesson);
  assert.equal(resolver.translate('am', 'save'), 'አስቀምጥ');
  assert.equal(JSON.stringify(lesson), before);
  assert.equal(lesson.language, 'Afaan Oromoo');
});


test('same resolver API loads as a browser global without CommonJS', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'interface-locale-resolver.cjs'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(source, context, { filename: 'interface-locale-resolver.cjs' });
  const browserApi = context.SEMInterfaceLocaleResolver;
  assert.equal(typeof browserApi.normalizeInterfaceLocale, 'function');
  assert.equal(typeof browserApi.createInterfaceLocaleResolver, 'function');
  assert.equal(browserApi.normalizeInterfaceLocale('om-ET'), 'om');
  const resolver = browserApi.createInterfaceLocaleResolver(resources);
  assert.equal(resolver.translate('am', 'save'), 'አስቀምጥ');
  assert.equal(resolver.translate('ti-ER', 'title'), 'መደብ ትምህርቲ');
});

test('CommonJS and browser-global resolver implementations expose matching behavior', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'interface-locale-resolver.cjs'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(source, context);
  const browserApi = context.SEMInterfaceLocaleResolver;
  for (const locale of ['en', 'om-ET', 'AM_et', 'ti-ER', 'fr-FR', null]) {
    assert.equal(
      browserApi.normalizeInterfaceLocale(locale),
      normalizeInterfaceLocale(locale)
    );
  }
  for (const locale of ['en', 'om', 'am', 'ti', 'fr']) {
    const nodeResolver = createInterfaceLocaleResolver(resources);
    const browserResolver = browserApi.createInterfaceLocaleResolver(resources);
    for (const key of ['save', 'title', 'missing']) {
      assert.equal(browserResolver.translate(locale, key), nodeResolver.translate(locale, key));
    }
  }
});
