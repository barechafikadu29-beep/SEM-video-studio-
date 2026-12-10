'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const resolver = require('../localization/locale-resolver.js');

test('normalizes supported locale tags and falls back safely for unsupported values', () => {
  assert.equal(resolver.normalizeLocale('EN'), 'en');
  assert.equal(resolver.normalizeLocale('en-US'), 'en');
  assert.equal(resolver.normalizeLocale('om_ET'), 'om');
  assert.equal(resolver.normalizeLocale('am'), 'am');
  assert.equal(resolver.normalizeLocale('ti'), 'ti');
  for (const value of [null, undefined, '', 'fr', 'xx-OM-variant', 42, {}]) {
    assert.equal(resolver.normalizeLocale(value), 'en');
  }
});

test('accepts only the four allowlisted interface locales', () => {
  for (const value of ['en', 'om', 'am', 'ti', 'EN-us', 'om_ET']) {
    assert.equal(resolver.isSupportedLocale(value), true, String(value));
  }
  for (const value of [null, undefined, '', 'fr', 7, {}]) {
    assert.equal(resolver.isSupportedLocale(value), false, String(value));
  }
});

test('reads and writes interface preference independently of lesson records', () => {
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
  assert.equal(resolver.readLocalePreference(storage), 'en');
  assert.equal(resolver.writeLocalePreference(storage, 'om-ET'), true);
  assert.equal(values.get(resolver.PREFERENCE_KEY), 'om');
  assert.equal(resolver.readLocalePreference(storage), 'om');
  assert.equal(resolver.writeLocalePreference(storage, 'fr'), false);
  assert.equal(values.get(resolver.PREFERENCE_KEY), 'om');
});

test('falls back to English when preference storage cannot be read or written', () => {
  const denied = {
    getItem() { throw new DOMException('Denied', 'SecurityError'); },
    setItem() { throw new DOMException('Denied', 'SecurityError'); }
  };
  assert.equal(resolver.readLocalePreference(denied), 'en');
  assert.equal(resolver.writeLocalePreference(denied, 'am'), false);
  assert.equal(resolver.writeLocalePreference(denied, 'unsupported'), false);
});

test('translator uses selected messages, English fallback and own-property interpolation', () => {
  const resources = {
    en: { messages: {
      greeting: 'Hello {teacher}',
      missing: 'Fallback {count}',
      onlyEnglish: 'English only',
      unsafe: 'Value: {value}'
    } },
    om: { messages: {
      greeting: 'Akkam {teacher}',
      unsafe: 'Gatii: {value}'
    } }
  };
  const translator = resolver.createTranslator(resources, 'om');
  assert.equal(translator.locale, 'om');
  assert.equal(translator.t('greeting', { teacher: 'Barsiisaa' }), 'Akkam Barsiisaa');
  assert.equal(translator.t('missing', { count: 3 }), 'Fallback 3');
  assert.equal(translator.t('onlyEnglish'), 'English only');
  assert.equal(translator.t('unsafe', { value: '<script>' }), 'Gatii: <script>');
  const inheritedValues = Object.create({ teacher: 'Inherited' });
  assert.equal(translator.t('greeting', inheritedValues), 'Akkam {teacher}');
  assert.deepEqual(translator.missingKeys(), ['missing', 'onlyEnglish']);
  assert.equal(Object.isFrozen(translator), true);
});

test('ignores inherited locale resources and inherited message keys', () => {
  const selectedMessages = Object.create({ injectedSelected: 'Inherited selected message' });
  selectedMessages.known = 'Akkam';
  const fallbackMessages = Object.create({ injectedFallback: 'Inherited fallback message' });
  fallbackMessages.known = 'Hello';
  const translator = resolver.createTranslator({
    en: { messages: fallbackMessages },
    om: { messages: selectedMessages }
  }, 'om');

  assert.equal(translator.t('known'), 'Akkam');
  assert.equal(translator.t('injectedSelected'), '');
  assert.equal(translator.t('injectedFallback'), '');
  assert.deepEqual(translator.missingKeys(), ['injectedSelected', 'injectedFallback']);

  const inheritedResources = Object.create({
    en: { messages: { greeting: 'Inherited English' } },
    om: { messages: { greeting: 'Inherited Afaan Oromoo' } }
  });
  const emptyTranslator = resolver.createTranslator(inheritedResources, 'om');
  assert.equal(emptyTranslator.t('greeting'), '');
  assert.deepEqual(emptyTranslator.missingKeys(), ['greeting']);
});

test('reports each missing key once and returns an empty string when no English fallback exists', () => {
  const translator = resolver.createTranslator({ en: { messages: {} }, ti: { messages: {} } }, 'ti');
  assert.equal(translator.t('notAvailable'), '');
  assert.equal(translator.t('notAvailable'), '');
  assert.deepEqual(translator.missingKeys(), ['notAvailable']);
});
