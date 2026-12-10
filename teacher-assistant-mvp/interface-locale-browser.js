(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SEMInterfaceLocale = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PREFERENCE_KEY = 'sem_interface_locale_v1';
  const SUPPORTED_LOCALES = Object.freeze(['en', 'om', 'am', 'ti']);

  function normalizeLocale(value) {
    if (typeof value !== 'string') return '';
    const language = value.trim().replace(/_/g, '-').toLowerCase().split('-')[0];
    return /^[a-z]{2,3}$/.test(language) ? language : '';
  }

  function createResolver(resources, fallbackLocale) {
    const dictionaries = resources && typeof resources === 'object' ? resources : {};
    const fallback = normalizeLocale(fallbackLocale || 'en') || 'en';

    function resolveLocale(requestedLocale) {
      const requested = normalizeLocale(requestedLocale);
      if (requested && Object.prototype.hasOwnProperty.call(dictionaries, requested)) return requested;
      if (Object.prototype.hasOwnProperty.call(dictionaries, fallback)) return fallback;
      return Object.keys(dictionaries).find(key =>
        dictionaries[key] && typeof dictionaries[key] === 'object'
      ) || fallback;
    }

    function translate(requestedLocale, key) {
      const selected = resolveLocale(requestedLocale);
      const selectedDictionary = dictionaries[selected];
      const fallbackDictionary = dictionaries[fallback];
      if (selectedDictionary && typeof selectedDictionary[key] === 'string') return selectedDictionary[key];
      if (fallbackDictionary && typeof fallbackDictionary[key] === 'string') return fallbackDictionary[key];
      return String(key);
    }

    return Object.freeze({ resolveLocale, translate });
  }

  function supportedLocale(value) {
    const locale = normalizeLocale(value);
    return SUPPORTED_LOCALES.includes(locale) ? locale : '';
  }

  function readPreference(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return { locale: 'en', storageAvailable: false, usedFallback: true };
      }
      const locale = supportedLocale(storage.getItem(PREFERENCE_KEY));
      return { locale: locale || 'en', storageAvailable: true, usedFallback: !locale };
    } catch (_error) {
      return { locale: 'en', storageAvailable: false, usedFallback: true };
    }
  }

  function writePreference(storage, value) {
    const locale = supportedLocale(value);
    if (!locale || !storage || typeof storage.setItem !== 'function') return false;
    try {
      storage.setItem(PREFERENCE_KEY, locale);
      return true;
    } catch (_error) {
      return false;
    }
  }

  return Object.freeze({
    PREFERENCE_KEY,
    SUPPORTED_LOCALES,
    normalizeLocale,
    createResolver,
    readPreference,
    writePreference
  });
});
