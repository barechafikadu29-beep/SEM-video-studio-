'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { previewBackupConflicts } = require('../test-online/SEM-Studio-Online/sync-workspace-backup-conflict-preview.cjs');
const { indexedDB } = require('fake-indexeddb');
const { createIndexedDbWorkspace } = require('../test-online/SEM-Studio-Online/sync-workspace-indexeddb.cjs');

function backupFixture() {
  return {
    format: 'sem-workspace-backup',
    formatVersion: 1,
    createdAt: '2026-12-05T00:00:00.000Z',
    productVersion: 'sem-test',
    accountPartition: 'teacher-A',
    records: [{
      accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-1',
      revision: 3, record: { id: 'plan-1', title: 'A lesson plan' },
      updatedAt: '2026-12-05T00:00:00.000Z'
    }],
    tombstones: [{
      accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'deleted-1',
      operationId: 'delete-1', expectedRevision: 4, createdAt: '2026-12-05T00:00:00.000Z'
    }],
    pendingOperations: [{
      accountId: 'teacher-A', operationId: 'delete-1', recordType: 'sem_content_plans',
      recordId: 'deleted-1', type: 'delete', expectedRevision: 4, payload: null,
      state: 'pending', attempts: 1, createdAt: '2026-12-05T00:00:00.000Z'
    }],
    manifest: { recordCount: 1, tombstoneCount: 1, pendingOperationCount: 1, hasPendingOperations: true },
    integrity: { algorithm: 'none', readBackValidated: true, note: 'structural only' }
  };
}
function destinationFixture() {
  return {
    accountPartition: 'teacher-A',
    snapshotVersion: 'local-snapshot-v1',
    capturedAt: '2026-12-05T00:00:00.000Z',
    complete: true,
    records: [],
    tombstones: [],
    pendingOperations: []
  };
}
const run = (backup, destination = destinationFixture(), account = 'teacher-A') =>
  previewBackupConflicts(JSON.stringify(backup), account, destination);
const statuses = result => result.preview.classifications.map(x => x.status);

test('conflict preview accepts the workspace adapter single-transaction snapshot', async t => {
  const dbName = 'sem-backup-conflict-preview-integration-' + Date.now();
  const workspace = createIndexedDbWorkspace({
    indexedDB,
    dbName,
    now: () => '2026-12-05T00:00:00.000Z'
  });
  t.after(() => workspace.close());
  await workspace.putRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-1',
    revision: 3, record: { id: 'plan-1', title: 'A lesson plan' }
  });
  await workspace.putRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'local-deleted',
    revision: 4, record: { id: 'local-deleted', title: 'Deleted locally' }
  });
  await workspace.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'local-deleted',
    operationId: 'local-delete-op', expectedRevision: 4
  });
  const snapshot = await workspace.readSnapshot('teacher-A');
  const result = run(backupFixture(), snapshot);
  assert.equal(result.valid, true);
  assert.equal(result.preview.destinationSnapshotVersion, 'sem-workspace-indexeddb-v1');
  assert.equal(result.preview.destinationSnapshotCapturedAt, '2026-12-05T00:00:00.000Z');
  assert.ok(result.preview.classifications.some(x => x.recordId === 'plan-1' && x.status === 'already-present'));
});

test('empty complete destination reports candidates without writes or dispatch', () => {
  const result = run(backupFixture());
  assert.equal(result.valid, true);
  assert.deepEqual(result.preview.counts, {
    'new-record-candidate': 1,
    'new-tombstone-candidate': 1,
    'pending-operation-candidate': 1
  });
  assert.equal(result.previewOnly, true);
  assert.equal(result.writesPerformed, false);
  assert.equal(result.networkRequestsPerformed, false);
  assert.equal(result.pendingOperationsDispatched, false);
  assert.equal(result.conflictsAutomaticallyResolved, 0);
});

test('identical records, tombstones, and operations are already present', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  destination.records = structuredClone(backup.records);
  destination.tombstones = structuredClone(backup.tombstones);
  destination.pendingOperations = structuredClone(backup.pendingOperations);
  const result = run(backup, destination);
  assert.equal(result.valid, true);
  assert.deepEqual(result.preview.counts, { 'already-present': 3 });
});

test('same record identity with changed payload or revision is a conflict', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  destination.records = [{
    ...structuredClone(backup.records[0]),
    revision: 4,
    record: { id: 'plan-1', title: 'A different lesson plan' }
  }];
  const result = run(backup, destination);
  assert.equal(result.valid, true);
  assert.ok(result.preview.classifications.some(x => x.category === 'record' && x.status === 'record-conflict'));
});

test('a destination tombstone protects a backup record even at a higher backup revision', () => {
  const backup = backupFixture();
  backup.records[0].revision = 999;
  const destination = destinationFixture();
  destination.tombstones = [{
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-1',
    operationId: 'local-delete-plan-1', expectedRevision: 3, createdAt: '2026-12-05T00:00:00.000Z'
  }];
  const result = run(backup, destination);
  assert.equal(result.valid, true);
  assert.ok(result.preview.classifications.some(x => x.recordId === 'plan-1' && x.status === 'tombstone-protection'));
});

test('backup tombstone against a visible destination record requires review and does not delete', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  destination.records = [{
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'deleted-1',
    revision: 99, record: { id: 'deleted-1', title: 'Still local' }, updatedAt: '2026-12-05T00:00:00.000Z'
  }];
  const result = run(backup, destination);
  assert.equal(result.valid, true);
  assert.ok(result.preview.classifications.some(x => x.status === 'delete-review-required'));
  assert.equal(result.writesPerformed, false);
});

test('same tombstone identity with different operation metadata is a conflict', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  destination.tombstones = [{
    ...structuredClone(backup.tombstones[0]),
    operationId: 'different-delete',
    expectedRevision: 3
  }];
  const result = run(backup, destination);
  assert.equal(result.valid, true);
  assert.ok(result.preview.classifications.some(x => x.status === 'tombstone-conflict'));
});

test('reused tombstone operation ID on another record is a tombstone conflict', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  destination.tombstones = [{
    accountId: 'teacher-A', recordType: 'sem_scripts', recordId: 'other-record',
    operationId: 'delete-1', expectedRevision: 4, createdAt: '2026-12-05T00:00:00.000Z'
  }];
  const result = run(backup, destination);
  assert.equal(result.valid, true);
  assert.ok(result.preview.classifications.some(x => x.category === 'tombstone' && x.status === 'tombstone-conflict'));
  assert.ok(result.preview.classifications.some(x => x.category === 'operation' && x.status === 'operation-conflict'));
});

test('reused operation ID with different record scope is an operation conflict', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  destination.tombstones = [{
    accountId: 'teacher-A', recordType: 'sem_scripts', recordId: 'other-record',
    operationId: 'delete-1', expectedRevision: 4, createdAt: '2026-12-05T00:00:00.000Z'
  }];
  destination.pendingOperations = [{
    accountId: 'teacher-A', operationId: 'delete-1', recordType: 'sem_scripts',
    recordId: 'other-record', type: 'delete', expectedRevision: 4, payload: null,
    state: 'pending', attempts: 0, createdAt: '2026-12-05T00:00:00.000Z'
  }];
  const result = run(backup, destination);
  assert.equal(result.valid, true);
  assert.ok(result.preview.classifications.some(x => x.category === 'operation' && x.status === 'operation-conflict'));
});

test('cross-account, incomplete, and malformed destination snapshots fail closed', () => {
  const backup = backupFixture();
  const crossAccount = destinationFixture(); crossAccount.accountPartition = 'teacher-B';
  assert.equal(run(backup, crossAccount).valid, false);
  const incomplete = destinationFixture(); incomplete.complete = false;
  assert.match(run(backup, incomplete).errors[0], /explicitly marked complete/);
  const malformed = destinationFixture();
  malformed.records.push({ accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'bad', revision: -1, record: {}, updatedAt: '2026-12-05T00:00:00.000Z' });
  assert.equal(run(backup, malformed).valid, false);
});

test('duplicate destination identities fail closed', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  destination.records = [backup.records[0], backup.records[0]];
  assert.match(run(backup, destination).errors[0], /duplicate record identities/);
});

test('classification order is deterministic regardless of array order', () => {
  const backup = backupFixture();
  backup.records.push({
    accountId: 'teacher-A', recordType: 'sem_scripts', recordId: 'script-2',
    revision: 1, record: { id: 'script-2', title: 'Script' }, updatedAt: '2026-12-05T00:00:00.000Z'
  });
  backup.manifest.recordCount = backup.records.length;
  const first = run(backup).preview.classifications;
  const reordered = structuredClone(backup);
  reordered.records.reverse();
  reordered.tombstones.reverse();
  reordered.pendingOperations.reverse();
  const second = run(reordered).preview.classifications;
  assert.deepEqual(second, first);
});

test('uses locale-independent code-point ordering for report identifiers', () => {
  const backup = backupFixture();
  backup.records.push({
    accountId: 'teacher-A', recordType: 'sem_scripts', recordId: 'a',
    revision: 1, record: { id: 'a', title: 'Lowercase' }, updatedAt: '2026-12-05T00:00:00.000Z'
  });
  backup.records.push({
    accountId: 'teacher-A', recordType: 'sem_scripts', recordId: 'B',
    revision: 1, record: { id: 'B', title: 'Uppercase' }, updatedAt: '2026-12-05T00:00:00.000Z'
  });
  backup.manifest.recordCount = backup.records.length;
  const result = run(backup);
  assert.equal(result.valid, true);
  const scriptIds = result.preview.classifications
    .filter(x => x.category === 'record' && x.recordType === 'sem_scripts')
    .map(x => x.recordId);
  assert.deepEqual(scriptIds, ['B', 'a']);
});

test('report excludes record payloads and does not mutate supplied destination', () => {
  const backup = backupFixture();
  const destination = destinationFixture();
  const before = structuredClone(destination);
  const result = run(backup, destination);
  assert.deepEqual(destination, before);
  const serialized = JSON.stringify(result.preview);
  assert.equal(serialized.includes('A lesson plan'), false);
  assert.equal(serialized.includes('Still local'), false);
  assert.equal(result.preview.classifications.some(x => Object.hasOwn(x, 'record')), false);
});

test('invalid backup returns a non-writing failure result', () => {
  const result = previewBackupConflicts('{bad json', 'teacher-A', destinationFixture());
  assert.equal(result.valid, false);
  assert.equal(result.preview, null);
  assert.equal(result.writesPerformed, false);
  assert.equal(result.networkRequestsPerformed, false);
  assert.equal(result.pendingOperationsDispatched, false);
});
