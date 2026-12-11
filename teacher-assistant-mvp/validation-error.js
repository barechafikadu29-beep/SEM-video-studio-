'use strict';

/**
 * Create a locale-neutral validation error while retaining the legacy
 * TypeError message for existing callers. Callers assign codes at the
 * validation failure site; English message parsing is intentionally avoided.
 *
 * Parameters must be JSON-safe metadata only (field paths, indexes, limits,
 * and static categories). Never pass lesson text, learner data, or student work.
 */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach(key => deepFreeze(value[key]));
  }
  return value;
}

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

const api = Object.freeze({ createValidationError });
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof globalThis !== 'undefined') globalThis.SemValidationErrors = api;
