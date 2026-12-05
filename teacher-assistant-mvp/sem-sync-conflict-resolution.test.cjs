'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeThreeWayConflict } = require('../test-online/SEM-Studio-Online/sync-conflict-resolution.cjs');

test('unchanged snapshots are classified without a candidate', () => {
  const row = { id: 'r1', title: 'Original', notes: null };
  assert.equal(analyzeThreeWayConflict({ base: row, local: row, remote: row }).status, 'unchanged');
});

test('local-only and remote-only changes are preserved as review candidates', () => {
  const base = { id: 'r1', title: 'Original' };
  const local = { id: 'r1', title: 'Local' };
  const remote = { id: 'r1', title: 'Original' };
  const l = analyzeThreeWayConflict({ base, local, remote });
  const r = analyzeThreeWayConflict({ base, local: base, remote: local });
  assert.equal(l.status, 'local-only');
  assert.deepEqual(l.candidate, local);
  assert.equal(l.requiresHumanApproval, true);
  assert.equal(r.status, 'remote-only');
  assert.deepEqual(r.candidate, local);
});

test('disjoint allowlisted field changes produce only a proposed merge', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', title: 'Original', notes: 'Base' },
    local: { id: 'r1', title: 'Local title', notes: 'Base' },
    remote: { id: 'r1', title: 'Original', notes: 'Remote notes' },
    mergeableFields: ['title', 'notes']
  });
  assert.equal(result.status, 'merge-candidate');
  assert.deepEqual(result.candidate, { id: 'r1', title: 'Local title', notes: 'Remote notes' });
  assert.equal(result.requiresHumanApproval, true);
});

test('same-field divergent edits are conflicts even when field is allowlisted', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', title: 'Base' },
    local: { id: 'r1', title: 'Local' },
    remote: { id: 'r1', title: 'Remote' },
    mergeableFields: ['title']
  });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.conflicts, [{ field: 'title', reason: 'both-sides-changed-field' }]);
});

test('disjoint changes are not merged unless every changed field is allowlisted', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', title: 'Base', script: 'Base script' },
    local: { id: 'r1', title: 'Local', script: 'Base script' },
    remote: { id: 'r1', title: 'Base', script: 'Remote script' },
    mergeableFields: ['title']
  });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.conflicts, [{ field: 'script', reason: 'field-not-allowlisted' }]);
});

test('identity fields cannot be merged or rewritten', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', title: 'Base', notes: 'Base' },
    local: { id: 'r2', title: 'Base', notes: 'Base' },
    remote: { id: 'r1', title: 'Base', notes: 'Remote' },
    mergeableFields: ['notes', 'id']
  });
  assert.equal(result.status, 'conflict');
  assert.ok(result.conflicts.some(x => x.field === 'id' && x.reason === 'identity-field-changed'));
});

test('identity changes are rejected even when only one side changed', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', title: 'Base' },
    local: { id: 'r2', title: 'Base' },
    remote: { id: 'r1', title: 'Base' },
    mergeableFields: ['id', 'title']
  });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.conflicts, [{ field: 'id', reason: 'identity-field-changed' }]);
});

test('missing and explicit null are distinct field values', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', notes: null },
    local: { id: 'r1' },
    remote: { id: 'r1', notes: 'Remote' },
    mergeableFields: ['notes']
  });
  assert.equal(result.status, 'conflict');
});

test('object key order does not create false conflicts', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', settings: { a: 1, b: 2 }, notes: 'Base' },
    local: { id: 'r1', settings: { b: 2, a: 1 }, notes: 'Local' },
    remote: { id: 'r1', settings: { a: 1, b: 2 }, notes: 'Base' }
  });
  assert.equal(result.status, 'local-only');
});

test('analysis does not mutate its inputs', () => {
  const base = { id: 'r1', title: 'Base', notes: 'Base' };
  const local = { id: 'r1', title: 'Local', notes: 'Base' };
  const remote = { id: 'r1', title: 'Base', notes: 'Remote' };
  const before = JSON.stringify([base, local, remote]);
  analyzeThreeWayConflict({ base, local, remote, mergeableFields: ['title', 'notes'] });
  assert.equal(JSON.stringify([base, local, remote]), before);
});

test('rejects cyclic or non-record snapshots', () => {
  const cyclic = { id: 'r1' };
  cyclic.self = cyclic;
  assert.throws(() => analyzeThreeWayConflict({ base: cyclic, local: {}, remote: {} }), /cyclic/);
  assert.throws(() => analyzeThreeWayConflict({ base: [], local: {}, remote: {} }), /plain record/);
});

test('preserves special JSON keys without changing object prototypes', () => {
  const base = JSON.parse('{"id":"r1","__proto__":{"safe":true},"notes":"Base"}');
  const local = JSON.parse('{"id":"r1","__proto__":{"safe":false},"notes":"Base"}');
  const remote = JSON.parse('{"id":"r1","__proto__":{"safe":true},"notes":"Remote"}');
  const result = analyzeThreeWayConflict({
    base, local, remote, mergeableFields: ['__proto__', 'notes']
  });
  assert.equal(result.status, 'merge-candidate');
  assert.equal(Object.getPrototypeOf(result.candidate), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(result.candidate, '__proto__'), true);
  assert.deepEqual(result.candidate['__proto__'], { safe: false });
  assert.equal(Object.prototype.safe, undefined);
});

test('rejects malformed identity-field policy input', () => {
  const snapshot = { id: 'r1', title: 'Base' };
  assert.throws(
    () => analyzeThreeWayConflict({ base: snapshot, local: snapshot, remote: snapshot, identityFields: 'id' }),
    /identityFields must be an array/
  );
  assert.throws(
    () => analyzeThreeWayConflict({ base: snapshot, local: snapshot, remote: snapshot, identityFields: ['id', 7] }),
    /identityFields must be an array/
  );
});

test('built-in identity fields cannot be removed by caller policy', () => {
  const base = { id: 'r1', account_id: 'acct-a', title: 'Base' };
  const local = { id: 'r2', account_id: 'acct-a', title: 'Local' };
  const remote = { id: 'r1', account_id: 'acct-a', title: 'Base' };
  const result = analyzeThreeWayConflict({
    base, local, remote,
    mergeableFields: ['id', 'account_id', 'title'],
    identityFields: []
  });
  assert.equal(result.status, 'conflict');
  assert.ok(result.conflicts.some(x => x.field === 'id' && x.reason === 'identity-field-changed'));
});


test('every built-in identity alias remains protected when caller policy is empty', () => {
  const identityFields = [
    'id', 'user_id', 'accountId', 'account_id',
    'recordId', 'record_id', 'recordType', 'record_type'
  ];
  for (const field of identityFields) {
    const base = { [field]: 'stable', title: 'Base' };
    const local = { [field]: 'changed', title: 'Local' };
    const remote = { [field]: 'stable', title: 'Base' };
    const result = analyzeThreeWayConflict({
      base, local, remote,
      mergeableFields: [field, 'title'],
      identityFields: []
    });
    assert.equal(result.status, 'conflict', field + ' must remain immutable');
    assert.ok(
      result.conflicts.some(x => x.field === field && x.reason === 'identity-field-changed'),
      field + ' must be reported as an identity-field conflict'
    );
  }
});


test('nested structured values are atomic conflict units, not deep-merged', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', settings: { theme: 'light', layout: 'list' } },
    local: { id: 'r1', settings: { theme: 'dark', layout: 'list' } },
    remote: { id: 'r1', settings: { theme: 'light', layout: 'grid' } },
    mergeableFields: ['settings']
  });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.conflicts, [
    { field: 'settings', reason: 'both-sides-changed-field' }
  ]);
});

test('identical concurrent edits converge without a divergent-field conflict', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', title: 'Base', notes: 'Base' },
    local: { id: 'r1', title: 'Agreed', notes: 'Base' },
    remote: { id: 'r1', title: 'Agreed', notes: 'Remote notes' },
    mergeableFields: ['title', 'notes']
  });
  assert.equal(result.status, 'merge-candidate');
  assert.deepEqual(result.candidate, {
    id: 'r1', title: 'Agreed', notes: 'Remote notes'
  });
  assert.equal(result.requiresHumanApproval, true);
});


test('arrays are atomic conflict units and are never merged by index', () => {
  const result = analyzeThreeWayConflict({
    base: { id: 'r1', tags: ['alpha', 'beta'] },
    local: { id: 'r1', tags: ['local', 'beta'] },
    remote: { id: 'r1', tags: ['alpha', 'remote'] },
    mergeableFields: ['tags']
  });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.conflicts, [
    { field: 'tags', reason: 'both-sides-changed-field' }
  ]);
});


test('rejects sparse arrays instead of silently treating holes as JSON null', () => {
  const sparse = [];
  sparse.length = 1;
  assert.throws(
    () => analyzeThreeWayConflict({ base: { value: sparse }, local: {}, remote: {} }),
    /dense JSON arrays/
  );
});

test('rejects accessor fields without invoking user-defined getters', () => {
  let getterCalled = false;
  const snapshot = { id: 'r1' };
  Object.defineProperty(snapshot, 'title', {
    enumerable: true,
    get() {
      getterCalled = true;
      return 'unexpected';
    }
  });
  assert.throws(
    () => analyzeThreeWayConflict({ base: snapshot, local: {}, remote: {} }),
    /enumerable data properties/
  );
  assert.equal(getterCalled, false);
});

test('rejects symbol-keyed fields rather than silently dropping them', () => {
  const snapshot = { id: 'r1' };
  snapshot[Symbol('hidden')] = 'not-json';
  assert.throws(
    () => analyzeThreeWayConflict({ base: snapshot, local: {}, remote: {} }),
    /symbol snapshot keys/
  );
});

test('rejects extra non-index properties on arrays', () => {
  const values = ['a'];
  values.metadata = 'not-json';
  assert.throws(
    () => analyzeThreeWayConflict({ base: { values }, local: {}, remote: {} }),
    /extra properties/
  );
});


test('rejects sparse mergeableFields and identityFields policy arrays', () => {
  const snapshot = { id: 'r1', title: 'Base' };
  const sparse = [];
  sparse.length = 1;
  assert.throws(
    () => analyzeThreeWayConflict({
      base: snapshot, local: snapshot, remote: snapshot, mergeableFields: sparse
    }),
    /dense JSON arrays/
  );
  assert.throws(
    () => analyzeThreeWayConflict({
      base: snapshot, local: snapshot, remote: snapshot, identityFields: sparse
    }),
    /dense JSON arrays/
  );
});

test('rejects accessor-backed policy entries without invoking getters', () => {
  let getterCalled = false;
  const mergeableFields = [];
  Object.defineProperty(mergeableFields, '0', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalled = true;
      return 'title';
    }
  });
  mergeableFields.length = 1;
  const snapshot = { id: 'r1', title: 'Base' };
  assert.throws(
    () => analyzeThreeWayConflict({
      base: snapshot, local: snapshot, remote: snapshot, mergeableFields
    }),
    /dense JSON arrays/
  );
  assert.equal(getterCalled, false);
});


test('rejects non-enumerable snapshot fields instead of silently dropping data', () => {
  const snapshot = { id: 'r1' };
  Object.defineProperty(snapshot, 'hidden', {
    value: 'must-not-disappear',
    enumerable: false
  });
  assert.throws(
    () => analyzeThreeWayConflict({ base: snapshot, local: {}, remote: {} }),
    /enumerable data properties/
  );
});

test('rejects undefined and non-finite values at every snapshot depth', () => {
  const invalidSnapshots = [
    { id: 'r1', nested: { value: undefined } },
    { id: 'r1', nested: { value: Number.NaN } },
    { id: 'r1', nested: { value: Number.POSITIVE_INFINITY } }
  ];
  for (const base of invalidSnapshots) {
    assert.throws(
      () => analyzeThreeWayConflict({ base, local: {}, remote: {} }),
      /undefined snapshot fields|finite JSON numbers/
    );
  }
});
