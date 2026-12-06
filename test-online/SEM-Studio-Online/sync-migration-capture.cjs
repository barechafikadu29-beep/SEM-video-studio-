'use strict';

// Captures an immutable, raw snapshot of SEM localStorage keys only.
// The adapter is injected: it never discovers browser globals, authenticates,
// parses values, writes storage, opens IndexedDB, or uses network APIs.
// Two matching passes detect observed changes, but are NOT an atomic snapshot.

const PREFIX = 'semStudioV1';
const DEFAULT_LIMITS = Object.freeze({ maxKeys: 500, maxValueCharacters: 2_000_000, maxTotalCharacters: 8_000_000 });

function isSemKey(key) {
  return key === PREFIX || (typeof key === 'string' && key.startsWith(PREFIX + ':'));
}

function readPass(storage, limits) {
  const keys = [];
  const length = storage.length;
  if (!Number.isSafeInteger(length) || length < 0) throw new Error('invalid storage length');
  for (let index = 0; index < length; index += 1) {
    const key = storage.key(index);
    if (key !== null && isSemKey(key)) keys.push(key);
  }
  const uniqueKeys = [...new Set(keys)].sort();
  if (uniqueKeys.length !== keys.length) throw new Error('duplicate storage key');
  if (uniqueKeys.length > limits.maxKeys) throw new RangeError('key limit exceeded');

  const entries = [];
  let totalCharacters = 0;
  for (const key of uniqueKeys) {
    const value = storage.getItem(key);
    if (typeof value !== 'string') throw new Error('recognized key disappeared during capture');
    if (value.length > limits.maxValueCharacters) throw new RangeError('per-value character limit exceeded');
    totalCharacters += key.length + value.length;
    if (totalCharacters > limits.maxTotalCharacters) throw new RangeError('total character limit exceeded');
    entries.push({ key, value });
  }
  return { keys: uniqueKeys, entries, totalCharacters };
}

function samePass(first, second) {
  if (first.keys.length !== second.keys.length) return false;
  for (let i = 0; i < first.keys.length; i += 1) {
    if (first.keys[i] !== second.keys[i] ||
        first.entries[i].value !== second.entries[i].value) return false;
  }
  return true;
}

function captureSemStorage(storage, limits = {}) {
  const configured = {
    maxKeys: limits.maxKeys ?? DEFAULT_LIMITS.maxKeys,
    maxValueCharacters: limits.maxValueCharacters ?? DEFAULT_LIMITS.maxValueCharacters,
    maxTotalCharacters: limits.maxTotalCharacters ?? DEFAULT_LIMITS.maxTotalCharacters
  };
  for (const [name, value] of Object.entries(configured)) {
    if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid capture limit: ' + name);
  }

  try {
    if (!storage || typeof storage.length !== 'number' ||
        typeof storage.key !== 'function' || typeof storage.getItem !== 'function') {
      throw new TypeError('invalid Storage-like object');
    }
    const first = readPass(storage, configured);
    const second = readPass(storage, configured);
    if (!samePass(first, second)) {
      throw new Error('SEM storage capture unstable; no snapshot was returned');
    }
    const entries = second.entries.map(({ key, value }) => Object.freeze({ key, value }));
    return Object.freeze({
      captureVersion: '1.1.0',
      entries: Object.freeze(entries),
      keyCount: entries.length,
      totalCharacters: second.totalCharacters,
      consistency: 'double_read_stable_not_atomic',
      readOnly: true,
      notice: 'Two read passes matched; this is not an atomic storage snapshot.'
    });
  } catch (error) {
    if (error instanceof RangeError) throw new RangeError('SEM storage capture refused: configured limit exceeded');
    if (error && error.message === 'SEM storage capture unstable; no snapshot was returned') {
      throw new Error('SEM storage capture unstable; no snapshot was returned');
    }
    throw new Error('SEM storage capture failed; no snapshot was returned');
  }
}

module.exports = { captureSemStorage, isSemKey, DEFAULT_LIMITS };
