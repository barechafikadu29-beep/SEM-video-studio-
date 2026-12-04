const test = require('node:test');
const assert = require('node:assert/strict');
const { assessSyncChange } = require('../test-online/SEM-Studio-Online/sync-conflict-core.cjs');

const base = { id: 'r1', title: 'Base title', notes: 'Base notes' };

test('local-only edit is ready to save with the current server revision as compare-and-swap token', () => {
  const result = assessSyncChange({
    base, local: { ...base, title: 'Local title' }, remote: base,
    baseRevision: 4, remoteRevision: 4
  });
  assert.equal(result.status, 'ready-to-save');
  assert.equal(result.expectedRevision, 4);
  assert.deepEqual(result.changedFields, ['title']);
});

test('remote-only edit is accepted when the local record still equals the base', () => {
  const remote = { ...base, notes: 'Remote notes' };
  const result = assessSyncChange({
    base, local: base, remote, baseRevision: 4, remoteRevision: 5
  });
  assert.equal(result.status, 'accept-remote');
  assert.deepEqual(result.record, remote);
  assert.equal(result.revision, 5);
});

test('concurrent edits to the same field preserve both versions as a conflict', () => {
  const local = { ...base, title: 'Local title' };
  const remote = { ...base, title: 'Remote title' };
  const result = assessSyncChange({
    base, local, remote, baseRevision: 4, remoteRevision: 5
  });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.local, local);
  assert.deepEqual(result.remote, remote);
  assert.deepEqual(result.localChangedFields, ['title']);
  assert.deepEqual(result.remoteChangedFields, ['title']);
});

test('concurrent edits to different fields are still preserved for explicit resolution', () => {
  const local = { ...base, title: 'Local title' };
  const remote = { ...base, notes: 'Remote notes' };
  const result = assessSyncChange({
    base, local, remote, baseRevision: 4, remoteRevision: 5
  });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(result.localChangedFields, ['title']);
  assert.deepEqual(result.remoteChangedFields, ['notes']);
});

test('local deletion is ready only when the remote copy has not changed', () => {
  const result = assessSyncChange({
    base, local: null, remote: base, baseRevision: 4, remoteRevision: 4,
    localDeleted: true
  });
  assert.equal(result.status, 'ready-to-delete');
  assert.equal(result.expectedRevision, 4);
});

test('remote deletion is accepted only when the local copy is unchanged', () => {
  const result = assessSyncChange({
    base, local: base, remote: null, baseRevision: 4, remoteRevision: 5,
    remoteDeleted: true
  });
  assert.equal(result.status, 'accept-remote-delete');
  assert.equal(result.revision, 5);
});

test('two deletions converge without creating a conflict', () => {
  const result = assessSyncChange({
    base, local: null, remote: null, baseRevision: 4, remoteRevision: 5,
    localDeleted: true, remoteDeleted: true
  });
  assert.equal(result.status, 'already-deleted');
});

test('a local edit conflicts with a remote deletion', () => {
  const local = { ...base, title: 'Keep my title' };
  const result = assessSyncChange({
    base, local, remote: null, baseRevision: 4, remoteRevision: 5,
    remoteDeleted: true
  });
  assert.equal(result.status, 'conflict');
  assert.equal(result.remoteDeleted, true);
});

test('stale remote responses are rejected', () => {
  const result = assessSyncChange({
    base, local: { ...base, title: 'Local' }, remote: base,
    baseRevision: 5, remoteRevision: 4
  });
  assert.equal(result.status, 'stale-remote');
});

test('changed remote content without a revision increment is flagged', () => {
  const result = assessSyncChange({
    base, local: { ...base, title: 'Local' }, remote: { ...base, notes: 'Unversioned remote change' },
    baseRevision: 4, remoteRevision: 4
  });
  assert.equal(result.status, 'revision-contract-violation');
});

test('a new local record is ready to create against revision zero', () => {
  const local = { id: 'new-1', title: 'New local record' };
  const result = assessSyncChange({
    base: null, local, remote: null, baseRevision: 0, remoteRevision: 0
  });
  assert.equal(result.status, 'ready-to-save');
  assert.equal(result.expectedRevision, 0);
});

test('invalid revisions are rejected without attempting a merge', () => {
  const result = assessSyncChange({
    base, local: { ...base, title: 'Local' }, remote: base,
    baseRevision: -1, remoteRevision: 4
  });
  assert.equal(result.status, 'invalid-revision');
});
