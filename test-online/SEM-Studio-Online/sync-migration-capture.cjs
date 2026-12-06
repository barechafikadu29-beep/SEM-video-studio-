'use strict';

// Captures an immutable, raw snapshot of SEM localStorage keys only.
// The adapter is intentionally injected: it never discovers browser globals,
// authenticates, parses values, writes storage, opens IndexedDB, or uses network APIs.

const PREFIX = 'semStudioV1';
const DEFAULT_LIMITS = Object.freeze({ maxKeys: 500, maxValueCharacters: 2_000_000, maxTotalCharacters: 8_000_000 });

function isSemKey(key) {
  return key === PREFIX || (typeof key === 'string' && key.startsWith(PREFIX + ':'));
}

function captureSemStorage(storage, limits = {}) {
  const maxKeys = limits.maxKeys ?? DEFAULT_LIMITS.maxKeys;
  const maxValueCharacters = limits.maxValueCharacters ?? DEFAULT_LIMITS.maxValueCharacters;
  const maxTotalCharacters = limits.maxTotalCharacters ?? DEFAULT_LIMITS.maxTotalCharacters;
  for (const [name, value] of Object.entries({ maxKeys, maxValueCharacters, maxTotalCharacters })) {
    if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid capture limit: ' + name);
  }
  if (!storage || typeof storage.length !== 'number' ||
      typeof storage.key !== 'function' || typeof storage.getItem !== 'function') {
    throw new TypeError('A readable Storage-like object is required');
  }

  try {
    const keys = [];
    const length = storage.length;
    if (!Number.isSafeInteger(length) || length < 0) throw new Error('invalid storage length');
    for (let index = 0; index < length; index += 1) {
      const key = storage.key(index);
      if (key !== null && isSemKey(key)) keys.push(key);
    }
    const uniqueKeys = [...new Set(keys)].sort();
    if (uniqueKeys.length > maxKeys) throw new RangeError('key limit exceeded');

    const entries = [];
    let totalCharacters = 0;
    for (const key of uniqueKeys) {
      const value = storage.getItem(key);
      if (value !== null && typeof value !== 'string') throw new Error('invalid storage value');
      const raw = value === null ? '' : value;
      if (raw.length > maxValueCharacters) throw new RangeError('per-value character limit exceeded');
      totalCharacters += key.length + raw.length;
      if (totalCharacters > maxTotalCharacters) throw new RangeError('total character limit exceeded');
      entries.push(Object.freeze({ key, value: raw }));
    }
    return Object.freeze({
      captureVersion: '1.0.0',
      entries: Object.freeze(entries),
      keyCount: entries.length,
      totalCharacters,
      readOnly: true,
      notice: 'Captured SEM storage snapshot only; no data was changed.'
    });
  } catch (error) {
    if (error instanceof RangeError) throw new RangeError('SEM storage capture refused: configured limit exceeded');
    throw new Error('SEM storage capture failed; no snapshot was returned');
  }
}

module.exports = { captureSemStorage, isSemKey, DEFAULT_LIMITS };
