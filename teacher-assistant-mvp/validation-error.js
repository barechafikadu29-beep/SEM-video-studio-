'use strict';

/**
 * Create a locale-neutral validation error while retaining the legacy
 * TypeError message for existing callers.
 *
 * Parameters must be JSON-safe metadata only (field paths, indexes, limits,
 * opaque IDs). Never pass lesson text, learner data, or student work.
 */
function createValidationError(message, code, params = {}) {
  if (typeof message !== 'string' || !message) throw new TypeError('message must be a non-empty string.');
  if (typeof code !== 'string' || !/^SEM_[A-Z0-9_]+$/.test(code)) throw new TypeError('code must be a stable SEM error identifier.');
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new TypeError('params must be a plain object.');
  const prototype = Object.getPrototypeOf(params);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError('params must be a plain object.');
  const serialized = JSON.stringify(params);
  if (serialized === undefined) throw new TypeError('params must be JSON-safe.');
  const normalizedParams = JSON.parse(serialized);
  const error = new TypeError(message);
  error.code = code;
  error.params = Object.freeze(normalizedParams);
  return error;
}

const api = Object.freeze({ createValidationError });
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof globalThis !== 'undefined') globalThis.SemValidationErrors = api;
