'use strict';

const DEFAULT_REQUIRED_LOCALES = Object.freeze(['en', 'om', 'am', 'ti']);

function isRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function placeholders(value) {
  return [...value.matchAll(/\\{([A-Za-z][A-Za-z0-9_]*)\\}/g)].map(match => match[1]).sort();
}

function sameList(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Checks technical completeness only. It cannot assess translation quality,
 * cultural suitability, or human approval.
 */
function validateInterfaceLocaleCatalogue(catalogues, requiredLocales = DEFAULT_REQUIRED_LOCALES) {
  const errors = [];
  if (!isRecord(catalogues)) {
    return { valid: false, errors: ['catalogues must be a plain object keyed by locale'] };
  }
  if (!Array.isArray(requiredLocales) || !requiredLocales.length ||
      requiredLocales.some(locale => typeof locale !== 'string' || !/^[a-z]{2,3}$/.test(locale)) ||
      new Set(requiredLocales).size !== requiredLocales.length) {
    return { valid: false, errors: ['requiredLocales must be a non-empty array of unique lowercase language codes'] };
  }
  if (!requiredLocales.includes('en')) {
    return { valid: false, errors: ['requiredLocales must include English (en) as the baseline locale'] };
  }

  const actualLocales = Object.keys(catalogues).sort();
  const expectedLocales = [...requiredLocales].sort();
  for (const locale of expectedLocales) {
    if (!Object.prototype.hasOwnProperty.call(catalogues, locale)) errors.push('missing locale: ' + locale);
  }
  for (const locale of actualLocales) {
    if (!requiredLocales.includes(locale)) errors.push('unsupported locale: ' + locale);
    if (!isRecord(catalogues[locale])) {
      errors.push('locale ' + locale + ' must contain a plain object');
    }
  }
  if (!isRecord(catalogues.en)) {
    return { valid: false, errors: [...errors, 'English (en) catalogue is required as the key and placeholder baseline'] };
  }

  const englishKeys = Object.keys(catalogues.en).sort();
  if (!englishKeys.length) errors.push('English (en) catalogue must not be empty');
  for (const key of englishKeys) {
    const value = catalogues.en[key];
    if (typeof value !== 'string' || !value.trim()) errors.push('en.' + key + ' must be a non-empty string');
  }

  for (const locale of requiredLocales) {
    const dictionary = catalogues[locale];
    if (!isRecord(dictionary)) continue;
    const keys = Object.keys(dictionary).sort();
    for (const key of englishKeys) {
      if (!Object.prototype.hasOwnProperty.call(dictionary, key)) {
        errors.push(locale + ' missing key: ' + key);
        continue;
      }
      const value = dictionary[key];
      if (typeof value !== 'string' || !value.trim()) {
        errors.push(locale + '.' + key + ' must be a non-empty string');
        continue;
      }
      if (typeof catalogues.en[key] === 'string' &&
          !sameList(placeholders(catalogues.en[key]), placeholders(value))) {
        errors.push(locale + '.' + key + ' placeholders must match en.' + key);
      }
    }
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(catalogues.en, key)) {
        errors.push(locale + ' has unexpected key: ' + key);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

module.exports = Object.freeze({ DEFAULT_REQUIRED_LOCALES, validateInterfaceLocaleCatalogue });
