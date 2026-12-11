(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SemDifferentiation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const validationErrors = typeof module !== 'undefined' && module.exports
    ? require('./validation-error')
    : (typeof globalThis !== 'undefined' ? globalThis.SemValidationErrors : null);
    const LIMITS = Object.freeze({ variants: 12, objectivesPerVariant: 50, id: 128, text: 500 });
  function fail(message, code = 'SEM_VALIDATION_INVALID_INPUT', params = {}) { if (validationErrors) throw validationErrors.createValidationError(message, code, params); throw new TypeError(message); }
  function plainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }
  function exactKeys(value, allowed, label) {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) fail(label + ' contains unsupported field: ' + key, 'SEM_VALIDATION_UNSUPPORTED_FIELD', { path: label });
    }
  }
  function text(value, label, required, max) {
    if (value === undefined || value === null) {
      if (required) fail(label + ' is required.', 'SEM_VALIDATION_REQUIRED_FIELD', { path: label });
      return '';
    }
    if (typeof value !== 'string') fail(label + ' must be text.', 'SEM_VALIDATION_INVALID_TYPE', { path: label, expected: 'text' });
    const normalized = value.trim();
    if (required && !normalized) fail(label + ' is required.', 'SEM_VALIDATION_REQUIRED_FIELD', { path: label });
    if (normalized.length > max) fail(label + ' exceeds ' + max + ' characters.', 'SEM_VALIDATION_TEXT_LIMIT', { path: label, limit: max });
    return normalized;
  }
  function validateDifferentiation(value, objectiveIds) {
    if (!plainObject(value)) fail('differentiation must be a plain object.', 'SEM_VALIDATION_INVALID_TYPE', { path: 'differentiation', expected: 'a plain object' });
    exactKeys(value, ['version', 'variants'], 'differentiation');
    if (value.version !== 1) fail('Unsupported differentiation version.', 'SEM_VALIDATION_UNSUPPORTED_VERSION', { path: 'differentiation.version' });
    if (!Array.isArray(value.variants)) fail('variants must contain at least one teacher-authored variant.', 'SEM_VALIDATION_INVALID_TYPE', { path: 'variants', expected: 'an array' });
    if (value.variants.length < 1) fail('variants must contain at least one teacher-authored variant.', 'SEM_VALIDATION_MINIMUM_ITEMS', { path: 'variants', min: 1 });
    if (value.variants.length > LIMITS.variants) fail('variants exceeds the limit of ' + LIMITS.variants + '.', 'SEM_VALIDATION_COLLECTION_LIMIT', { path: 'variants', limit: LIMITS.variants });
    const knownObjectives = new Set(objectiveIds || []);
    const seen = new Set();
    const variants = value.variants.map((row, index) => {
      const label = 'variants[' + index + ']';
      if (!plainObject(row)) fail(label + ' must be a plain object.', 'SEM_VALIDATION_INVALID_TYPE', { path: label, expected: 'a plain object' });
      exactKeys(row, ['id', 'label', 'activity', 'objectiveIds', 'teacherNote'], label);
      const id = text(row.id, label + '.id', true, LIMITS.id);
      if (seen.has(id)) fail('variants contains duplicate ID: ' + id, 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: 'variants', kind: 'ID' });
      seen.add(id);
      const variantLabel = text(row.label, label + '.label', true, LIMITS.text);
      const activity = text(row.activity, label + '.activity', true, LIMITS.text);
      if (!Array.isArray(row.objectiveIds)) fail(label + '.objectiveIds must be an array.', 'SEM_VALIDATION_INVALID_TYPE', { path: label + '.objectiveIds', expected: 'an array' });
      if (row.objectiveIds.length > LIMITS.objectivesPerVariant) fail(label + '.objectiveIds exceeds the limit of ' + LIMITS.objectivesPerVariant + '.', 'SEM_VALIDATION_COLLECTION_LIMIT', { path: label + '.objectiveIds', limit: LIMITS.objectivesPerVariant });
      const links = new Set();
      const linkedIds = row.objectiveIds.map((rawId, linkIndex) => {
        const objectiveId = text(rawId, label + '.objectiveIds[' + linkIndex + ']', true, LIMITS.id);
        if (!knownObjectives.has(objectiveId)) fail(label + ' references unknown objective: ' + objectiveId, 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', { path: label });
        if (links.has(objectiveId)) fail(label + ' contains duplicate objective link: ' + objectiveId, 'SEM_VALIDATION_DUPLICATE_REFERENCE', { path: label, kind: 'objective link' });
        links.add(objectiveId);
        return objectiveId;
      });
      return {
        id,
        label: variantLabel,
        activity,
        objectiveIds: linkedIds,
        teacherNote: text(row.teacherNote, label + '.teacherNote', false, LIMITS.text)
      };
    });
    return { version: 1, variants };
  }
  return Object.freeze({ LIMITS, validateDifferentiation });
});
