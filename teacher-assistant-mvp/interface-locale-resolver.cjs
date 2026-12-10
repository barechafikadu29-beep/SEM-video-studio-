'use strict';

/**
 * Resolve interface copy independently from lesson-plan content.
 *
 * Locale resource shape:
 * {
 *   en: { save: 'Save' },
 *   om: { save: 'Olkaa'i' },
 *   am: { save: 'አስቀምጥ' },
 *   ti: { save: 'ኣቐምጥ' }
 * }
 *
 * The resolver is deliberately pure: it never reads or writes lesson records,
 * browser storage, network state, or the planner's existing "language" field.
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

module.exports = { normalizeInterfaceLocale, createInterfaceLocaleResolver };
