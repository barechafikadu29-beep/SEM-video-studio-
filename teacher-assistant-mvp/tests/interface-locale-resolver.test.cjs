'use strict';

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

test('invalid locale dictionary values fall back instead of selecting an unusable locale', () => {
  const resolver = createInterfaceLocaleResolver({
    en: { save: 'Save' },
    om: null,
    am: 'not-a-dictionary',
    ti: ['not', 'a', 'dictionary']
  });
  for (const locale of ['om', 'am', 'ti']) {
    assert.equal(resolver.resolveLocale(locale), 'en');
    assert.equal(resolver.translate(locale, 'save'), 'Save');
  }
});

test('inherited dictionaries and inherited translation keys are not treated as resources', () => {
  const inheritedResources = Object.create({
    om: { save: 'Inherited translation' }
  });
  inheritedResources.en = { save: 'Save' };
  const inheritedDictionary = Object.create({ cancel: 'Inherited cancel' });
  inheritedDictionary.save = 'Save';
  inheritedResources.am = inheritedDictionary;

  const resolver = createInterfaceLocaleResolver(inheritedResources);
  assert.equal(resolver.resolveLocale('om'), 'en');
  assert.equal(resolver.translate('am', 'cancel'), 'cancel');
});

test('non-object top-level resources safely use the configured fallback label', () => {
  const resolver = createInterfaceLocaleResolver(['not', 'a', 'dictionary']);
  assert.equal(resolver.resolveLocale('om'), 'en');
  assert.equal(resolver.translate('om', 'save'), 'save');
});
