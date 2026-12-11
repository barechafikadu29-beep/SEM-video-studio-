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

function assertJsonSafe(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('params must contain only finite JSON numbers.');
    return;
  }
  if (typeof value !== 'object') throw new TypeError('params must contain only JSON values.');
  if (seen.has(value)) throw new TypeError('params must not contain circular references.');
  seen.add(value);
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, index)) throw new TypeError('params must not contain sparse arrays.');
      assertJsonSafe(value[index], seen);
    }
  } else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new TypeError('params must contain only plain objects.');
    if (Object.getOwnPropertySymbols(value).length) throw new TypeError('params must not contain symbol keys.');
    for (const key of Object.keys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        throw new TypeError('params must not contain accessor properties.');
      }
      assertJsonSafe(descriptor.value, seen);
    }
  }
  seen.delete(value);
}

function createValidationError(message, code, params = {}) {
  if (typeof message !== 'string' || !message) throw new TypeError('message must be a non-empty string.');
  if (typeof code !== 'string' || !/^SEM_[A-Z0-9_]+$/.test(code)) throw new TypeError('code must be a stable SEM error identifier.');
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new TypeError('params must be a plain object.');
  assertJsonSafe(params);
  const normalizedParams = deepFreeze(JSON.parse(JSON.stringify(params)));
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
