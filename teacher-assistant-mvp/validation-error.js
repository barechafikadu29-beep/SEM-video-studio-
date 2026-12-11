'use strict';

/**
 * Convert existing validator messages into stable, locale-neutral metadata.
 * Patterns deliberately capture generated field paths and static categories,
 * never user-authored values or imported identifiers.
 */
function classifyValidationFailure(message) {
  if (typeof message !== 'string') throw new TypeError('message must be a string.');
  const patterns = [
    [/^(.+) is required\.$/, 'SEM_VALIDATION_REQUIRED_FIELD', m => ({ path: m[1] })],
    [/^(.+) must be (text|an array|a plain object)\.$/, 'SEM_VALIDATION_INVALID_TYPE', m => ({ path: m[1], expected: m[2] })],
    [/^(.+) exceeds (\d+) characters\.$/, 'SEM_VALIDATION_TEXT_LIMIT', m => ({ path: m[1], limit: Number(m[2]) })],
    [/^(.+) exceeds the limit of (\d+)\.$/, 'SEM_VALIDATION_COLLECTION_LIMIT', m => ({ path: m[1], limit: Number(m[2]) })],
    [/^(.+) contains unsupported field: .+$/, 'SEM_VALIDATION_UNSUPPORTED_FIELD', m => ({ path: m[1] })],
    [/^Unsupported (.+) version\.$/, 'SEM_VALIDATION_UNSUPPORTED_VERSION', m => ({ path: m[1] + '.version' })],
    [/^(.+) references unknown objective:/, 'SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE', m => ({ path: m[1] })],
    [/^(.+) contains duplicate (ID|objective link|objective):/, 'SEM_VALIDATION_DUPLICATE_REFERENCE', m => ({ path: m[1], kind: m[2] })],
    [/^(.+) conflicts with linked assessment evidence/, 'SEM_VALIDATION_CONFLICTING_EVIDENCE', m => ({ path: m[1] })],
    [/^variants must contain at least one teacher-authored variant\.$/, 'SEM_VALIDATION_MINIMUM_ITEMS', () => ({ path: 'variants', min: 1 })]
  ];
  for (const [pattern, code, params] of patterns) {
    const match = message.match(pattern);
    if (match) return Object.freeze({ code, params: params(match) });
  }
  return Object.freeze({ code: 'SEM_VALIDATION_INVALID_INPUT', params: Object.freeze({}) });
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach(key => deepFreeze(value[key]));
  }
  return value;
}

/**
 * Create a locale-neutral validation error while retaining the legacy
 * TypeError message for existing callers.
 *
 * Parameters must be JSON-safe metadata only (field paths, indexes, limits,
 * and static categories). Never pass lesson text, learner data, or student work.
 */
function createValidationError(message, code, params = {}) {
  if (typeof message !== 'string' || !message) throw new TypeError('message must be a non-empty string.');
  if (typeof code !== 'string' || !/^SEM_[A-Z0-9_]+$/.test(code)) throw new TypeError('code must be a stable SEM error identifier.');
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new TypeError('params must be a plain object.');
  const prototype = Object.getPrototypeOf(params);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError('params must be a plain object.');
  const serialized = JSON.stringify(params);
  if (serialized === undefined) throw new TypeError('params must be JSON-safe.');
  const normalizedParams = deepFreeze(JSON.parse(serialized));
  const error = new TypeError(message);
  Object.defineProperties(error, {
    code: { value: code, enumerable: true },
    params: { value: normalizedParams, enumerable: true }
  });
  return error;
}

function createValidationErrorFromMessage(message) {
  const failure = classifyValidationFailure(message);
  return createValidationError(message, failure.code, failure.params);
}

const api = Object.freeze({
  classifyValidationFailure,
  createValidationError,
  createValidationErrorFromMessage
});
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof globalThis !== 'undefined') globalThis.SemValidationErrors = api;
