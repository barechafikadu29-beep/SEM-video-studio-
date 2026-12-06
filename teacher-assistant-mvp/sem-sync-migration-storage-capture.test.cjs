'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { KEYS, captureWorkspaceStorage } = require('../test-online/SEM-Studio-Online/sync-migration-storage-capture.cjs');
const { previewWorkspaceMigration } = require('../test-online/SEM-Studio-Online/sync-migration-preview.cjs');

function fakeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const calls = { key: 0, getItem: 0, setItem: 0, removeItem: 0, clear: 0 };
  const storage = {
    get length() { return values.size; },
    key(index) {
      calls.key += 1;
      return [...values.keys()].sort()[index] ?? null;
    },
    getItem(key) {
      calls.getItem += 1;
      if (storage.beforeGet) storage.beforeGet(key, calls.getItem, values);
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) { calls.setItem += 1; values.set(key, String(value)); },
    removeItem(key) { calls.removeItem += 1; values.delete(key); },
    clear() { calls.clear += 1; values.clear(); },
    values,
    calls,
    beforeGet: null
  };
  return storage;
}

test('captures only the exact SEM key and recognized SEM-prefixed workspace keys', () => {
  const storage = fakeStorage({
    [KEYS.global]: '{"episodes":[],"plans":[],"media":[]}',
    [KEYS.owner]: 'unverified-owner',
    [KEYS.scopedPrefix + 'account-A']: '{"episodes":[],"plans":[],"media":[]}',
    [KEYS.archivePrefix + 'account-B']: '{"episodes":[],"plans":[],"media":[]}',
    unrelated: 'do not capture',
    'semStudioV1x': 'not a recognized prefix'
  });
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'captured');
  assert.deepEqual(result.entries.map(entry => entry.key), [
    KEYS.global, KEYS.owner, KEYS.archivePrefix + 'account-B', KEYS.scopedPrefix + 'account-A'
  ].sort());
  assert.equal(result.entries.some(entry => entry.key === 'unrelated'), false);
  assert.equal(result.entries.some(entry => entry.key === 'semStudioV1x'), false);
});

test('performs two read passes and reports the limitation rather than claiming atomicity', () => {
  const storage = fakeStorage({ [KEYS.global]: 'legacy' });
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'captured');
  assert.equal(result.consistency, 'double_read_stable_not_atomic');
  assert.equal(storage.calls.getItem, 2);
  assert.equal(result.previewOnly, true);
  assert.equal(result.writesPerformed, false);
});

test('returns no candidate entries when a value changes between passes', () => {
  const storage = fakeStorage({ [KEYS.global]: 'first' });
  storage.beforeGet = (_key, count, values) => {
    if (count === 2) values.set(KEYS.global, 'second');
  };
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'unstable');
  assert.equal(result.consistency, 'double_read_changed');
  assert.deepEqual(result.changedKeys, [KEYS.global]);
  assert.deepEqual(result.entries, []);
});

test('detects a recognized key added between passes', () => {
  const storage = fakeStorage({ [KEYS.global]: 'legacy' });
  storage.beforeGet = (_key, count, values) => {
    if (count === 1) values.set(KEYS.owner, 'owner');
  };
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'unstable');
  assert.deepEqual(result.entries, []);
  assert.deepEqual(result.changedKeys, [KEYS.owner]);
});

test('fails closed when a recognized key disappears during the first pass', () => {
  const storage = fakeStorage({ [KEYS.global]: 'legacy', [KEYS.owner]: 'owner' });
  storage.beforeGet = (key, count, values) => {
    if (count === 1 && key === KEYS.global) values.delete(KEYS.owner);
  };
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'capture_failed');
  assert.equal(result.errorCode, 'storage_value_missing_or_not_string');
  assert.deepEqual(result.entries, []);
});

test('fails closed when a storage read throws and does not return partial data', () => {
  const storage = fakeStorage({ [KEYS.global]: 'legacy' });
  storage.beforeGet = () => { throw new Error('storage_read_failed'); };
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'capture_failed');
  assert.equal(result.errorCode, 'storage_read_failed');
  assert.deepEqual(result.entries, []);
});

test('fails closed when a discovered key disappears during a read pass', () => {
  const storage = fakeStorage({ [KEYS.global]: 'legacy' });
  storage.beforeGet = (_key, _count, values) => values.delete(KEYS.global);
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'capture_failed');
  assert.equal(result.errorCode, 'storage_value_missing_or_not_string');
  assert.deepEqual(result.entries, []);
});

test('rejects an invalid storage interface and invalid key limits', () => {
  assert.equal(captureWorkspaceStorage(null).errorCode, 'invalid_storage_interface');
  assert.throws(() => captureWorkspaceStorage(fakeStorage(), { maxKeys: 0 }), /maxKeys/);
});


test('fails closed when reading the storage interface itself throws', () => {
  const storage = fakeStorage({ [KEYS.global]: 'legacy' });
  Object.defineProperty(storage, 'length', {
    configurable: true,
    get() { throw new Error('storage_access_blocked'); }
  });
  const result = captureWorkspaceStorage(storage);
  assert.equal(result.status, 'capture_failed');
  assert.equal(result.errorCode, 'storage_access_blocked');
  assert.deepEqual(result.entries, []);
});

test('never calls any storage mutation method', () => {
  const storage = fakeStorage({ [KEYS.global]: 'legacy' });
  captureWorkspaceStorage(storage);
  assert.deepEqual({
    setItem: storage.calls.setItem,
    removeItem: storage.calls.removeItem,
    clear: storage.calls.clear
  }, { setItem: 0, removeItem: 0, clear: 0 });
});

test('captured raw values feed the existing pure migration preview without changing storage', () => {
  const workspace = JSON.stringify({ episodes: [], plans: [], media: [] });
  const storage = fakeStorage({ [KEYS.global]: workspace });
  const captured = captureWorkspaceStorage(storage);
  assert.equal(captured.status, 'captured');
  const preview = previewWorkspaceMigration({
    storageEntries: captured.entries,
    activeAccountId: 'account-A',
    policyVersion: 'capture-test-1'
  });
  assert.equal(preview.previewOnly, true);
  assert.equal(preview.sources[0].ownership.kind, 'unclaimed_legacy');
  assert.equal(storage.values.get(KEYS.global), workspace);
  assert.equal(storage.calls.setItem + storage.calls.removeItem + storage.calls.clear, 0);
});
