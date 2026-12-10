(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SEMInterfaceLocaleResolver = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Resolve interface copy independently from lesson-plan content.
   * This module is pure and safe to load as a browser script or CommonJS module.
   */
  function normalizeInterfaceLocale(value) {
    if (typeof value !== 'string') return '';
    const normalized = value.trim().replace(/_/g, '-').toLowerCase();
    if (!normalized) return '';
    const language = normalized.split('-')[0];
    return /^[a-z]{2,3}$/.test(language) ? language : '';
  }

  function createInterfaceLocaleResolver(resources, fallbackLocale = 'en') {
    const dictionaries = resources && typeof resources === 'object' ? resources : {};
    const fallback = normalizeInterfaceLocale(fallbackLocale) || 'en';

    function resolveLocale(requestedLocale) {
      const requested = normalizeInterfaceLocale(requestedLocale);
      if (requested && Object.prototype.hasOwnProperty.call(dictionaries, requested)) {
        return requested;
      }
      if (Object.prototype.hasOwnProperty.call(dictionaries, fallback)) return fallback;
      const firstAvailable = Object.keys(dictionaries).find(key =>
        dictionaries[key] && typeof dictionaries[key] === 'object'
      );
      return firstAvailable || fallback;
    }

    function translate(requestedLocale, key) {
      const selected = resolveLocale(requestedLocale);
      const selectedDictionary = dictionaries[selected];
      const fallbackDictionary = dictionaries[fallback];
      if (selectedDictionary && typeof selectedDictionary[key] === 'string') {
        return selectedDictionary[key];
      }
      if (fallbackDictionary && typeof fallbackDictionary[key] === 'string') {
        return fallbackDictionary[key];
      }
      return String(key);
    }

    return Object.freeze({ resolveLocale, translate });
  }

  return Object.freeze({ normalizeInterfaceLocale, createInterfaceLocaleResolver });
});
