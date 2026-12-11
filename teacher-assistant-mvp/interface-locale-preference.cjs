(function (root, factory) {
  'use strict';
  let resolverApi = root && root.SEMInterfaceLocaleResolver;
  if (typeof module === 'object' && module.exports) {
    resolverApi = require('./interface-locale-resolver.cjs');
  }
  const api = factory(resolverApi);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SEMInterfaceLocalePreference = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (resolverApi) {
  'use strict';

  if (!resolverApi || typeof resolverApi.normalizeInterfaceLocale !== 'function') {
    throw new Error('Load SEMInterfaceLocaleResolver before the interface preference helper.');
  }

  const INTERFACE_LOCALE_PREFERENCE_KEY = 'sem_interface_locale_v1';
  const SUPPORTED_INTERFACE_LOCALES = Object.freeze(['en', 'om', 'am', 'ti']);

  function canonicalSupportedLocale(value) {
    const locale = resolverApi.normalizeInterfaceLocale(value);
    return SUPPORTED_INTERFACE_LOCALES.includes(locale) ? locale : '';
  }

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

  return Object.freeze({
    INTERFACE_LOCALE_PREFERENCE_KEY,
    SUPPORTED_INTERFACE_LOCALES,
    readInterfaceLocalePreference,
    writeInterfaceLocalePreference
  });
});
