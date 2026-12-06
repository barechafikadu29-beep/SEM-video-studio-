'use strict';

// Read-only, pre-activation capture of SEM's recognized localStorage keys.
// This module never reads browser globals and never writes to storage.
// Two identical passes detect observed changes, but do NOT create an atomic
// localStorage snapshot or protect against changes that occur and revert
// between reads. Call before activateUserStorage() or loadCloud().

const KEYS = Object.freeze({
  global: 'semStudioV1',
  owner: 'semStudioV1:owner',
  scopedPrefix: 'semStudioV1:',
  archivePrefix: 'semStudioV1:legacyArchive:'
});

function recognized(key) {
  return key === KEYS.global || key === KEYS.owner ||
    (typeof key === 'string' && key.startsWith(KEYS.scopedPrefix));
}

function enumerate(storage, maxKeys) {
  const length = storage.length;
  if (!Number.isSafeInteger(length) || length < 0 || length > maxKeys) {
    throw new Error('storage_key_count_out_of_range');
  }
  const keys = [];
  for (let i = 0; i < length; i += 1) {
    const key = storage.key(i);
    if (key !== null && recognized(key)) keys.push(key);
  }
  keys.sort();
  if (new Set(keys).size !== keys.length) throw new Error('duplicate_storage_key');
  return keys;
}

function readPass(storage, maxKeys) {
  const keys = enumerate(storage, maxKeys);
  const entries = [];
  for (const key of keys) {
    const value = storage.getItem(key);
    if (typeof value !== 'string') throw new Error('storage_value_missing_or_not_string');
    entries.push({ key, value });
  }
  return { keys, entries };
}

function samePass(a, b) {
  if (a.keys.length !== b.keys.length) return false;
  for (let i = 0; i < a.keys.length; i += 1) {
    if (a.keys[i] !== b.keys[i] || a.entries[i].value !== b.entries[i].value) return false;
  }
  return true;
}

function captureWorkspaceStorage(storage, options = {}) {
  const maxKeys = options.maxKeys === undefined ? 5000 : options.maxKeys;
  if (!Number.isSafeInteger(maxKeys) || maxKeys < 1) {
    throw new TypeError('maxKeys must be a positive safe integer');
  }
  try {
    if (!storage || typeof storage.key !== 'function' ||
        typeof storage.getItem !== 'function' ||
        !Number.isSafeInteger(storage.length)) {
      return {
        status: 'capture_failed',
        consistency: 'not_established',
        entries: [],
        changedKeys: [],
        errorCode: 'invalid_storage_interface',
        previewOnly: true,
        writesPerformed: false
      };
    }
    const first = readPass(storage, maxKeys);
    const second = readPass(storage, maxKeys);
    if (!samePass(first, second)) {
      const firstValues = new Map(first.entries.map(entry => [entry.key, entry.value]));
      const secondValues = new Map(second.entries.map(entry => [entry.key, entry.value]));
      const allKeys = [...new Set([...first.keys, ...second.keys])].sort();
      const changedKeys = allKeys.filter(key => firstValues.get(key) !== secondValues.get(key));
      return {
        status: 'unstable',
        consistency: 'double_read_changed',
        entries: [],
        changedKeys,
        errorCode: null,
        previewOnly: true,
        writesPerformed: false
      };
    }
    return {
      status: 'captured',
      consistency: 'double_read_stable_not_atomic',
      entries: second.entries.map(({ key, value }) => ({ key, value })),
      changedKeys: [],
      errorCode: null,
      previewOnly: true,
      writesPerformed: false
    };
  } catch (error) {
    const code = error && typeof error.message === 'string'
      ? error.message
      : 'storage_read_failed';
    return {
      status: 'capture_failed',
      consistency: 'not_established',
      entries: [],
      changedKeys: [],
      errorCode: code,
      previewOnly: true,
      writesPerformed: false
    };
  }
}

module.exports = { KEYS, captureWorkspaceStorage };
