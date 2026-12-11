(function (root, factory) {
  'use strict';
  let resolverApi = root && root.SEMInterfaceLocaleResolver;
  let preferenceApi = root && root.SEMInterfaceLocalePreference;
  if (typeof module === 'object' && module.exports) {
    resolverApi = require('./interface-locale-resolver.cjs');
    preferenceApi = require('./interface-locale-preference.cjs');
  }
  const api = factory(resolverApi, preferenceApi);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SEMInterfaceLocale = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (resolverApi, preferenceApi) {
  'use strict';

  if (!resolverApi || !preferenceApi) {
    throw new Error('Load the shared interface locale resolver and preference modules first.');
  }

  // Compatibility aliases only: all behavior remains in the shared modules.
  return Object.freeze({
    PREFERENCE_KEY: preferenceApi.INTERFACE_LOCALE_PREFERENCE_KEY,
    SUPPORTED_LOCALES: preferenceApi.SUPPORTED_INTERFACE_LOCALES,
    normalizeLocale: resolverApi.normalizeInterfaceLocale,
    createResolver: resolverApi.createInterfaceLocaleResolver,
    readPreference: preferenceApi.readInterfaceLocalePreference,
    writePreference: preferenceApi.writeInterfaceLocalePreference
  });
});
