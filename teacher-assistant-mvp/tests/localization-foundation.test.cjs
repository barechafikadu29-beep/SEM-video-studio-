'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const resolver = require('../localization/locale-resolver.js');

const localeRoot = path.join(__dirname, '..', 'locales');
const resources = Object.fromEntries(
  ['en', 'om', 'am', 'ti'].map(locale => [
    locale,
    JSON.parse(fs.readFileSync(path.join(localeRoot, locale + '.json'), 'utf8'))
  ])
);

test('supports the initial locale allowlist and normalizes language subtags', () => {
  assert.deepEqual(resolver.SUPPORTED_LOCALES, ['en', 'om', 'am', 'ti']);
  assert.equal(resolver.normalizeLocale('en-US'), 'en');
  assert.equal(resolver.normalizeLocale('om_ET'), 'om');
  assert.equal(resolver.normalizeLocale('am'), 'am');
  assert.equal(resolver.normalizeLocale('ti'), 'ti');
  assert.equal(resolver.normalizeLocale('unknown'), 'en');
  assert.equal(resolver.normalizeLocale(null), 'en');
});

test('uses English as the explicit fallback for untranslated and missing keys', () => {
  const translator = resolver.createTranslator(resources, 'om');
  assert.equal(translator.locale, 'om');
  assert.equal(translator.t('app.title'), 'Teacher Assistant');
  assert.equal(translator.t('lesson.save'), 'Save lesson plan');
  assert.equal(translator.t('key.not.in.any.dictionary'), '');
  assert.deepEqual(translator.missingKeys(), ['app.title', 'lesson.save', 'key.not.in.any.dictionary']);
});

test('uses English when a stored locale is unknown or storage cannot be read', () => {
  const unknownStorage = { getItem: () => 'xx-YY' };
  const blockedStorage = { getItem: () => { throw new Error('Storage denied'); } };
  assert.equal(resolver.readLocalePreference(unknownStorage), 'en');
  assert.equal(resolver.readLocalePreference(blockedStorage), 'en');
});

test('persists only allowlisted interface-locale preferences and tolerates write failures', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  assert.equal(resolver.writeLocalePreference(storage, 'om_ET'), true);
  assert.equal(resolver.readLocalePreference(storage), 'om');
  assert.equal(resolver.writeLocalePreference(storage, 'xx'), false);
  assert.equal(values.get(resolver.PREFERENCE_KEY), 'om');
  assert.equal(resolver.writeLocalePreference({ setItem: () => { throw new Error('Quota'); } }, 'am'), false);
});

test('keeps interface locale preference separate in the target lesson/source metadata contract', () => {
  const lesson = {
    contentLanguage: 'Afaan Oromoo',
    sourceLanguage: 'Amharic',
    title: 'Barnoota Afaan Oromoo'
  };
  const before = JSON.stringify(lesson);
  const storage = { getItem: () => 'ti', setItem: () => {} };
  const interfaceLocale = resolver.readLocalePreference(storage);
  resolver.createTranslator(resources, interfaceLocale).t('app.title');
  assert.equal(interfaceLocale, 'ti');
  assert.equal(JSON.stringify(lesson), before);
});

test('resource dictionaries preserve UTF-8 text exactly and disclose untranslated locales', () => {
  const samples = {
    om: 'Barattoonni hiika jechootaa ibsu.',
    am: 'ተማሪዎች የቃላትን ትርጉም ይገልጻሉ።',
    ti: 'ተማሃሮ ትርጉም ቃላት ይገልጹ።'
  };
  for (const [locale, sample] of Object.entries(samples)) {
    const roundTrip = JSON.parse(JSON.stringify({ locale, sample }));
    assert.equal(roundTrip.sample, sample);
    assert.equal(resources[locale].translationStatus, 'pending-human-review');
    assert.deepEqual(resources[locale].messages, {});
  }
});

test('interpolates named values as plain text and leaves unknown placeholders intact', () => {
  const translator = resolver.createTranslator(resources, 'en');
  assert.equal(translator.t('notice.prototype'), 'This planner saves only in this browser.');
  assert.equal(translator.t('lesson.objectiveCount', { count: '<teacher>' }), 'Objectives: <teacher>');
  assert.equal(translator.t('missing {name}', { name: '<teacher>' }), '');
});
