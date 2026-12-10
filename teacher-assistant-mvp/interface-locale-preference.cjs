'use strict';

const { normalizeInterfaceLocale } = require('./interface-locale-resolver.cjs');

const INTERFACE_LOCALE_PREFERENCE_KEY = 'sem_interface_locale_v1';
const SUPPORTED_INTERFACE_LOCALES = Object.freeze(['en', 'om', 'am', 'ti']);

function canonicalSupportedLocale(value) {
  const locale = normalizeInterfaceLocale(value);
  return SUPPORTED_INTERFACE_LOCALES.includes(locale) ? locale : '';
}

/**
 * Read only the fixed interface-preference key. Storage failures and invalid
 * values safely fall back to English without touching lesson-plan storage.
 */
function readInterfaceLocalePreference(storage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') {
      return { locale: 'en', storageAvailable: false, usedFallback: true };
    }
    const stored = storage.getItem(INTERFACE_LOCALE_PREFERENCE_KEY);
    const locale = canonicalSupportedLocale(stored);
    return {
      locale: locale || 'en',
      storageAvailable: true,
      usedFallback: !locale
    };
  } catch (_error) {
    return { locale: 'en', storageAvailable: false, usedFallback: true };
  }
}

/**
 * Write only a supported canonical interface locale to the fixed preference
 * key. Invalid values and storage failures return false; callers should
 * continue rendering in English or the last successfully selected locale.
 */
function writeInterfaceLocalePreference(storage, value) {
  const locale = canonicalSupportedLocale(value);
  if (!locale) return false;
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(INTERFACE_LOCALE_PREFERENCE_KEY, locale);
    return true;
  } catch (_error) {
    return false;
  }
}

module.exports = {
  INTERFACE_LOCALE_PREFERENCE_KEY,
  SUPPORTED_INTERFACE_LOCALES,
  readInterfaceLocalePreference,
  writeInterfaceLocalePreference
};
