(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SemDifferentiation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const validationErrors = typeof module !== 'undefined' && module.exports
    ? require('./validation-error')
    : (typeof globalThis !== 'undefined' ? globalThis.SemValidationErrors : null);
  function validationFailure(message) {
    const patterns = [
      [/^(.+) is required\.$/, 'SEM_VALIDATION_REQUIRED_FIELD', (m) => ({ path: m[1] })],
      [/^(.+) must be (text|an array|a plain object)\.$/, 'SEM_VALIDATION_INVALID_TYPE', (m) => ({ path: m[1], expected: m[2] })],
      [/^(.+) exceeds (\d+) characters\.$/, 'SEM_VALIDATION_TEXT_LIMIT', (m) => ({ path: m[1], limit: Number(m[2]) })],
      [/^(.+) exceeds the limit of (\d+)\.$/, 'SEM_VALIDATION_COLLECTION_LIMIT', (m) => ({ path: m[1], limit: Number(m[2]) })],
      [/^(.+) contains unsupported field: (.+)$/, 'SEM_VALIDATION_UNSUPPORTED_FIELD', (m) => ({ path: m[1], field: m[2] })],
      [/^Unsupported (.+) version\.$/, 'SEM_VALIDATION_UNSUPPORTED_VERSION', (m) => ({ path: m[1] + '.version' })],
      [/^(.+) references unknown objective:/, 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', (m) => ({ path: m[1] })],
      [/^(.+) contains duplicate (ID|objective link|objective):/, 'SEM_VALIDATION_DUPLICATE_REFERENCE', (m) => ({ path: m[1], kind: m[2] })],
      [/^(.+) conflicts with linked assessment evidence/, 'SEM_VALIDATION_CONFLICTING_EVIDENCE', (m) => ({ path: m[1] })]
    ];
    for (const [pattern, code, params] of patterns) {
      const match = message.match(pattern);
      if (match) return { code, params: params(match) };
    }
    return { code: 'SEM_VALIDATION_INVALID_INPUT', params: {} };
  }

  const LIMITS = Object.freeze({ variants: 12, objectivesPerVariant: 50, id: 128, text: 500 });
  function fail(message) { const failure = validationFailure(message); if (validationErrors) throw validationErrors.createValidationError(message, failure.code, failure.params); throw new TypeError(message); }
  function plainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }
  function exactKeys(value, allowed, label) {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) fail(label + ' contains unsupported field: ' + key);
    }
  }
  function text(value, label, required, max) {
    if (value === undefined || value === null) {
      if (required) fail(label + ' is required.');
      return '';
    }
    if (typeof value !== 'string') fail(label + ' must be text.');
    const normalized = value.trim();
    if (required && !normalized) fail(label + ' is required.');
    if (normalized.length > max) fail(label + ' exceeds ' + max + ' characters.');
    return normalized;
  }
  function validateDifferentiation(value, objectiveIds) {
    if (!plainObject(value)) fail('differentiation must be a plain object.');
    exactKeys(value, ['version', 'variants'], 'differentiation');
    if (value.version !== 1) fail('Unsupported differentiation version.');
    if (!Array.isArray(value.variants) || value.variants.length < 1) fail('variants must contain at least one teacher-authored variant.');
    if (value.variants.length > LIMITS.variants) fail('variants exceeds the limit of ' + LIMITS.variants + '.');
    const knownObjectives = new Set(objectiveIds || []);
    const seen = new Set();
    const variants = value.variants.map((row, index) => {
      const label = 'variants[' + index + ']';
      if (!plainObject(row)) fail(label + ' must be a plain object.');
      exactKeys(row, ['id', 'label', 'activity', 'objectiveIds', 'teacherNote'], label);
      const id = text(row.id, label + '.id', true, LIMITS.id);
      if (seen.has(id)) fail('variants contains duplicate ID: ' + id);
      seen.add(id);
      const variantLabel = text(row.label, label + '.label', true, LIMITS.text);
      const activity = text(row.activity, label + '.activity', true, LIMITS.text);
      if (!Array.isArray(row.objectiveIds)) fail(label + '.objectiveIds must be an array.');
      if (row.objectiveIds.length > LIMITS.objectivesPerVariant) fail(label + '.objectiveIds exceeds the limit of ' + LIMITS.objectivesPerVariant + '.');
      const links = new Set();
      const linkedIds = row.objectiveIds.map((rawId, linkIndex) => {
        const objectiveId = text(rawId, label + '.objectiveIds[' + linkIndex + ']', true, LIMITS.id);
        if (!knownObjectives.has(objectiveId)) fail(label + ' references unknown objective: ' + objectiveId);
        if (links.has(objectiveId)) fail(label + ' contains duplicate objective link: ' + objectiveId);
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
