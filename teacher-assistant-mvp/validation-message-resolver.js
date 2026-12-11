'use strict';

(function installSemValidationMessages(global) {

const ENGLISH_MESSAGES = Object.freeze({
  SEM_VALIDATION_REQUIRED_FIELD: 'Complete the required information.',
  SEM_VALIDATION_INVALID_TYPE: 'Check the format of this information.',
  SEM_VALIDATION_TEXT_LIMIT: 'Shorten this text to {limit} characters or fewer.',
  SEM_VALIDATION_COLLECTION_LIMIT: 'Reduce the number of items to {limit} or fewer.',
  SEM_VALIDATION_UNSUPPORTED_FIELD: 'This item contains information the planner does not support. Review the item and remove unsupported information.',
  SEM_VALIDATION_UNSUPPORTED_VERSION: 'This item uses a version this planner cannot read.',
  SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE: 'Choose an objective that exists in this lesson plan.',
  SEM_VALIDATION_DUPLICATE_REFERENCE: 'Remove the duplicate {kind}.',
  SEM_VALIDATION_CONFLICTING_EVIDENCE: 'Review this objective: it is marked as both assessed and not assessed.',
  SEM_VALIDATION_MINIMUM_ITEMS: 'Add at least {min} teacher-designed variant.',
  SEM_VALIDATION_INVALID_INPUT: 'Check the information and try again.'
});

const PLACEHOLDERS = Object.freeze({
  SEM_VALIDATION_TEXT_LIMIT: ['limit'],
  SEM_VALIDATION_COLLECTION_LIMIT: ['limit'],
  SEM_VALIDATION_DUPLICATE_REFERENCE: ['kind'],
  SEM_VALIDATION_MINIMUM_ITEMS: ['min']
});

const SAFE_KINDS = Object.freeze({
  ID: 'identifier',
  objective: 'objective',
  'objective link': 'objective link'
});

const GENERIC_MESSAGE = ENGLISH_MESSAGES.SEM_VALIDATION_INVALID_INPUT;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function ownDataValue(value, key) {
  if (!value || typeof value !== 'object') return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
    ? descriptor.value
    : undefined;
}

function safeParameters(value) {
  if (!isPlainObject(value)) return {};
  const result = {};
  for (const key of ['limit', 'min', 'kind']) {
    const item = ownDataValue(value, key);
    if ((key === 'limit' || key === 'min')
      && Number.isSafeInteger(item) && item >= 0 && item <= 1000000) {
      result[key] = item;
    } else if (key === 'kind' && typeof item === 'string'
      && Object.prototype.hasOwnProperty.call(SAFE_KINDS, item)) {
      result[key] = SAFE_KINDS[item];
    }
  }
  return result;
}

function renderTemplate(template, code, params) {
  if (typeof template !== 'string' || !template.trim()) return null;
  const expected = PLACEHOLDERS[code] || [];
  const found = Array.from(template.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g), match => match[1]);
  if (found.length !== expected.length
    || expected.some(name => found.filter(value => value === name).length !== 1)
    || found.some(name => !expected.includes(name))) return null;
  let output = template;
  for (const name of expected) {
    if (!Object.prototype.hasOwnProperty.call(params, name)) return null;
    output = output.replace('{' + name + '}', String(params[name]));
  }
  return output;
}

function resolveValidationMessage(error, options = {}) {
  const rawCode = ownDataValue(error, 'code');
  const code = typeof rawCode === 'string' && /^SEM_[A-Z0-9_]+$/.test(rawCode)
    ? rawCode
    : 'SEM_VALIDATION_INVALID_INPUT';
  const englishTemplate = Object.prototype.hasOwnProperty.call(ENGLISH_MESSAGES, code)
    ? ENGLISH_MESSAGES[code]
    : GENERIC_MESSAGE;
  const params = safeParameters(ownDataValue(error, 'params'));
  const rawLocale = ownDataValue(options, 'locale');
  const locale = typeof rawLocale === 'string' && /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(rawLocale)
    ? rawLocale
    : 'en';
  const rawCatalogues = ownDataValue(options, 'catalogues');
  const catalogues = isPlainObject(rawCatalogues) ? rawCatalogues : {};
  const localeCatalogue = locale === 'en' ? null : ownDataValue(catalogues, locale);
  const translatedTemplate = isPlainObject(localeCatalogue)
    ? ownDataValue(localeCatalogue, code)
    : undefined;
  const candidate = renderTemplate(translatedTemplate, code, params);
  return candidate || renderTemplate(englishTemplate, code, params) || GENERIC_MESSAGE;
}

const api = Object.freeze({ resolveValidationMessage, ENGLISH_MESSAGES });
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (global) global.SemValidationMessages = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
