'use strict';

const SUPPORTED_LOCALES = Object.freeze(['en', 'om', 'am', 'ti']);
const DEFAULT_LOCALE = 'en';
const PREFERENCE_KEY = 'sem_teacher_locale_v1';

function normalizeLocale(value) {
  const candidate = typeof value === 'string'
    ? value.trim().toLowerCase().replace(/_/g, '-').split('-')[0]
    : DEFAULT_LOCALE;
  return SUPPORTED_LOCALES.includes(candidate) ? candidate : DEFAULT_LOCALE;
}

function isSupportedLocale(value) {
  return typeof value === 'string' &&
    SUPPORTED_LOCALES.includes(value.trim().toLowerCase().replace(/_/g, '-').split('-')[0]);
}

function readLocalePreference(storage, key = PREFERENCE_KEY) {
  try {
    return normalizeLocale(storage.getItem(key));
  } catch (_error) {
    return DEFAULT_LOCALE;
  }
}

function writeLocalePreference(storage, locale, key = PREFERENCE_KEY) {
  if (!isSupportedLocale(locale)) return false;
  try {
    storage.setItem(key, normalizeLocale(locale));
    return true;
  } catch (_error) {
    return false;
  }
}

function createTranslator(resources, requestedLocale = DEFAULT_LOCALE) {
  const locale = normalizeLocale(requestedLocale);
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const fallbackResource = resources && hasOwn(resources, 'en') ? resources.en : null;
  const selectedResource = resources && hasOwn(resources, locale) ? resources[locale] : null;
  const fallback = fallbackResource && hasOwn(fallbackResource, 'messages') && fallbackResource.messages
    ? fallbackResource.messages
    : {};
  const selected = selectedResource && hasOwn(selectedResource, 'messages') && selectedResource.messages
    ? selectedResource.messages
    : {};
  const missing = [];

  function t(key, values = {}) {
    let message = hasOwn(selected, key) ? selected[key] : undefined;
    if (typeof message !== 'string') {
      missing.push(key);
      message = hasOwn(fallback, key) ? fallback[key] : undefined;
    }
    if (typeof message !== 'string') return '';
    return message.replace(/\{([A-Za-z0-9_]+)\}/g, (token, name) =>
      Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token
    );
  }

  return Object.freeze({
    locale,
    t,
    missingKeys: () => [...new Set(missing)]
  });
}

const api = Object.freeze({
  SUPPORTED_LOCALES,
  DEFAULT_LOCALE,
  PREFERENCE_KEY,
  normalizeLocale,
  isSupportedLocale,
  readLocalePreference,
  writeLocalePreference,
  createTranslator
});

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
} else if (typeof globalThis !== 'undefined') {
  globalThis.SEMLocaleResolver = api;
}
