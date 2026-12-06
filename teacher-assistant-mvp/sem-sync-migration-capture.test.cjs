'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { captureSemStorage } = require('../test-online/SEM-Studio-Online/sync-migration-capture.cjs');

function fakeStorage(pairs, calls = []) {
  const entries = pairs.slice();
  return {
    get length() { calls.push('length'); return entries.length; },
    key(index) { calls.push('key'); return entries[index]?.[0] ?? null; },
    getItem(key) { calls.push('get:' + key); return entries.find(x => x[0] === key)?.[1] ?? null; },
    setItem() { calls.push('setItem'); throw new Error('write forbidden'); },
    removeItem() { calls.push('removeItem'); throw new Error('write forbidden'); },
    clear() { calls.push('clear'); throw new Error('write forbidden'); }
  };
}

test('captures exact raw SEM values, including malformed JSON and all source classes', () => {
  const malformed = '{broken secret bytes';
  const storage = fakeStorage([
    ['semStudioV1:owner', 'unverified claim'],
    ['semStudioV1:legacyArchive:account-A', '{"old":true}'],
    ['semStudioV1:account-B', '{"b":2}'],
    ['semStudioV1', malformed],
    ['unrelated.secret', 'must not be captured']
  ]);
  const snapshot = captureSemStorage(storage);
  assert.deepEqual(snapshot.entries, [
    { key: 'semStudioV1', value: malformed },
    { key: 'semStudioV1:account-B', value: '{"b":2}' },
    { key: 'semStudioV1:legacyArchive:account-A', value: '{"old":true}' },
    { key: 'semStudioV1:owner', value: 'unverified claim' }
  ]);
  assert.equal(snapshot.consistency, 'double_read_stable_not_atomic');
  assert.equal(snapshot.readOnly, true);
  assert.equal(snapshot.keyCount, 4);
  assert.ok(Object.isFrozen(snapshot) && Object.isFrozen(snapshot.entries) && Object.isFrozen(snapshot.entries[0]));
});

test('ordering is deterministic regardless of storage enumeration order', () => {
  const pairs = [['semStudioV1:z', 'z'], ['semStudioV1:a', 'a'], ['semStudioV1', 'g']];
  assert.deepEqual(captureSemStorage(fakeStorage(pairs)).entries,
    captureSemStorage(fakeStorage(pairs.slice().reverse())).entries);
});

test('reads only SEM keys and performs no storage writes', () => {
  const calls = [];
  captureSemStorage(fakeStorage([
    ['other', 'private'], ['semStudioV1:x', 'x'], ['also.other', 'private']
  ], calls));
  assert.deepEqual(calls.filter(x => x.startsWith('get:')), ['get:semStudioV1:x', 'get:semStudioV1:x']);
  assert.equal(calls.some(x => ['setItem', 'removeItem', 'clear'].includes(x)), false);
});


test('fails closed when a value changes between the two read passes', () => {
  let reads = 0;
  const storage = {
    get length() { return 1; },
    key() { return 'semStudioV1'; },
    getItem() { reads += 1; return reads === 1 ? 'first' : 'second'; }
  };
  assert.throws(() => captureSemStorage(storage), error =>
    error.message === 'SEM storage capture unstable; no snapshot was returned');
});

test('fails closed when the recognized key set changes between passes', () => {
  let pass = 0;
  const storage = {
    get length() { return pass === 0 ? 1 : 2; },
    key(index) {
      if (index === 0) return 'semStudioV1';
      return pass === 0 ? null : 'semStudioV1:owner';
    },
    getItem(key) {
      if (key === 'semStudioV1') pass += 1;
      return key === 'semStudioV1' ? 'legacy' : 'owner';
    }
  };
  assert.throws(() => captureSemStorage(storage), error =>
    error.message === 'SEM storage capture unstable; no snapshot was returned');
});

test('storage access failures return sanitized errors without raw values', () => {
  const storage = {
    length: 1,
    key() { throw new Error('secret raw value leaked'); },
    getItem() { throw new Error('secret raw value leaked'); }
  };
  assert.throws(() => captureSemStorage(storage), error => {
    assert.equal(error.message, 'SEM storage capture failed; no snapshot was returned');
    assert.equal(error.message.includes('secret'), false);
    return true;
  });
});

test('key count, per-value, and total limits fail closed without partial snapshots', () => {
  assert.throws(() => captureSemStorage(fakeStorage([
    ['semStudioV1:a', 'a'], ['semStudioV1:b', 'b']
  ]), { maxKeys: 1 }), /configured limit exceeded/);
  assert.throws(() => captureSemStorage(fakeStorage([
    ['semStudioV1:a', '12345']
  ]), { maxValueCharacters: 4 }), /configured limit exceeded/);
  assert.throws(() => captureSemStorage(fakeStorage([
    ['semStudioV1:a', '123'], ['semStudioV1:b', '456']
  ]), { maxTotalCharacters: 10 }), /configured limit exceeded/);
});

test('rejects malformed limits and non-Storage-like inputs', () => {
  assert.throws(() => captureSemStorage(fakeStorage([]), { maxKeys: -1 }), /Invalid capture limit/);
  assert.throws(() => captureSemStorage(null), /SEM storage capture failed/);
  const throwingLength = Object.defineProperty({}, 'length', { get() { throw new Error('private source value'); } });
  assert.throws(() => captureSemStorage(throwingLength), error => {
    assert.equal(error.message, 'SEM storage capture failed; no snapshot was returned');
    assert.equal(error.message.includes('private source value'), false);
    return true;
  });
});
