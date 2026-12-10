'use strict';

/**
 * Resolve interface copy independently from lesson-plan content.
 *
 * Locale resource shape:
 * {
 *   en: { save: 'Save' },
 *   om: { save: "Olkaa'i" },
 *   am: { save: 'አስቀምጥ' },
 *   ti: { save: 'ኣቐምጥ' }
 * }
 *
 * The resolver is deliberately pure: it never reads or writes lesson records,
 * browser storage, network state, or the planner's existing "language" field.
 */
function isDictionary(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeInterfaceLocale(value) {
  if (typeof value !== 'string') return '';
  const normalized = value.trim().replace(/_/g, '-').toLowerCase();
  if (!normalized) return '';
  const language = normalized.split('-')[0];
  return /^[a-z]{2,3}$/.test(language) ? language : '';
}

function createInterfaceLocaleResolver(resources, fallbackLocale = 'en') {
  const dictionaries = isDictionary(resources) ? resources : {};
  const fallback = normalizeInterfaceLocale(fallbackLocale) || 'en';
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  function resolveLocale(requestedLocale) {
    const requested = normalizeInterfaceLocale(requestedLocale);
    if (requested && hasOwn(dictionaries, requested) && isDictionary(dictionaries[requested])) {
      return requested;
    }
    if (hasOwn(dictionaries, fallback) && isDictionary(dictionaries[fallback])) return fallback;
    const firstAvailable = Object.keys(dictionaries).find(key => isDictionary(dictionaries[key]));
    return firstAvailable || fallback;
  }

  function translate(requestedLocale, key) {
    const selected = resolveLocale(requestedLocale);
    const selectedDictionary = dictionaries[selected];
    const fallbackDictionary = dictionaries[fallback];
    const selectedValue = isDictionary(selectedDictionary) && hasOwn(selectedDictionary, key)
      ? selectedDictionary[key]
      : undefined;
    if (typeof selectedValue === 'string') return selectedValue;

    const fallbackValue = isDictionary(fallbackDictionary) && hasOwn(fallbackDictionary, key)
      ? fallbackDictionary[key]
      : undefined;
    if (typeof fallbackValue === 'string') return fallbackValue;
    return String(key);
  }

  return Object.freeze({ resolveLocale, translate });
}

module.exports = { normalizeInterfaceLocale, createInterfaceLocaleResolver };
