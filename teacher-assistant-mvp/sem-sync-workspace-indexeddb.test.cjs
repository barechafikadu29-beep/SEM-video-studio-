'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { indexedDB, IDBObjectStore } = require('fake-indexeddb');
const { createIndexedDbWorkspace } = require('../test-online/SEM-Studio-Online/sync-workspace-indexeddb.cjs');

let counter = 0;
function setup() {
  let tick = 0;
  const workspace = createIndexedDbWorkspace({
    indexedDB,
    dbName: 'sem-workspace-test-' + (++counter),
    now: () => new Date(Date.UTC(2026, 11, 5, 0, 0, tick++)).toISOString()
  });
  return workspace;
}
const row = (recordId, title, revision = 4) => ({
  accountId: 'teacher-A', recordType: 'sem_content_plans', recordId, revision,
  record: { id: recordId, title }
});

test('delete atomically hides the row and persists tombstone plus retry operation', async t => {
  const db = setup(); t.after(() => db.close());
  await db.putRecord(row('plan-1', 'Unit plan'));
  const result = await db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-1',
    operationId: 'delete-1', expectedRevision: 4
  });
  assert.equal(result.queued, true);
  assert.deepEqual(await db.listVisible('teacher-A', 'sem_content_plans'), []);
  assert.equal((await db.listTombstones('teacher-A')).length, 1);
  const ops = await db.listPendingOperations('teacher-A');
  assert.equal(ops.length, 1);
  assert.equal(ops[0].type, 'delete');
  assert.equal(ops[0].expectedRevision, 4);
  assert.equal(ops[0].payload, null);
});

test('tombstone survives reload and blocks stale cloud snapshot resurrection', async t => {
  const first = setup();
  const name = 'sem-workspace-reopen-' + (++counter);
  // Use a stable database name for the close/reopen scenario.
  await first.close();
  const dbName = name;
  const db1 = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db1.close());
  await db1.putRecord(row('plan-2', 'Old plan'));
  await db1.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-2',
    operationId: 'delete-2', expectedRevision: 4
  });
  await db1.close();
  const db2 = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db2.close());
  const applied = await db2.applyRemoteSnapshot('teacher-A', 'sem_content_plans', [
    { recordId: 'plan-2', revision: 99, record: { id: 'plan-2', title: 'Stale cloud copy' } },
    { recordId: 'plan-3', revision: 1, record: { id: 'plan-3', title: 'Another plan' } }
  ]);
  assert.deepEqual(applied, { accepted: 1, ignored: 1 });
  assert.deepEqual((await db2.listVisible('teacher-A', 'sem_content_plans')).map(x => x.recordId), ['plan-3']);
  assert.equal((await db2.listTombstones('teacher-A')).length, 1);
});

test('acknowledgement removes delivery item but never removes tombstone', async t => {
  const db = setup(); t.after(() => db.close());
  await db.putRecord(row('plan-4', 'Delete me'));
  await db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-4',
    operationId: 'delete-4', expectedRevision: 4
  });
  const result = await db.acknowledgeDelete({
    accountId: 'teacher-A', operationId: 'delete-4', recordId: 'plan-4',
    recordType: 'sem_content_plans', revision: 5, deleted: true, outcome: 'applied'
  });
  assert.deepEqual(result, { acknowledged: true, tombstoneRetained: true, outcome: 'applied' });
  assert.equal((await db.listPendingOperations('teacher-A')).length, 0);
  assert.equal((await db.listTombstones('teacher-A')).length, 1);
  const staleSnapshot = await db.applyRemoteSnapshot('teacher-A', 'sem_content_plans', [
    { recordId: 'plan-4', revision: 100, record: { id: 'plan-4', title: 'Stale cloud restore' } }
  ]);
  assert.deepEqual(staleSnapshot, { accepted: 0, ignored: 1 });
  assert.deepEqual(await db.listVisible('teacher-A', 'sem_content_plans'), []);
  await assert.rejects(db.putRecord(row('plan-4', 'Stale restore')), /tombstoned/);
});

test('same operation retry is idempotent and changed key reuse is rejected', async t => {
  const db = setup(); t.after(() => db.close());
  await db.putRecord(row('plan-5', 'Retry me'));
  const input = {
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-5',
    operationId: 'delete-5', expectedRevision: 4
  };
  assert.equal((await db.deleteRecord(input)).queued, true);
  assert.equal((await db.deleteRecord(input)).queued, false);
  await assert.rejects(db.deleteRecord({ ...input, expectedRevision: 3 }), /reused with different/);
  assert.equal((await db.listPendingOperations('teacher-A')).length, 1);
});

test('account partitioning prevents one teacher from seeing or deleting another teacher record', async t => {
  const db = setup(); t.after(() => db.close());
  await db.putRecord(row('same-id', 'Teacher A'));
  await db.putRecord({ ...row('same-id', 'Teacher B'), accountId: 'teacher-B' });
  assert.equal((await db.listVisible('teacher-A', 'sem_content_plans')).length, 1);
  assert.equal((await db.listVisible('teacher-B', 'sem_content_plans')).length, 1);
  await db.deleteRecord({
    accountId: 'teacher-B', recordType: 'sem_content_plans', recordId: 'same-id',
    operationId: 'teacher-b-delete', expectedRevision: 4
  });
  assert.equal((await db.listVisible('teacher-A', 'sem_content_plans')).length, 1);
  assert.deepEqual((await db.listVisible('teacher-B', 'sem_content_plans')), []);
});

test('delete rejects stale local revisions without changing any store', async t => {
  const db = setup(); t.after(() => db.close());
  await db.putRecord(row('plan-6', 'Keep me', 7));
  await assert.rejects(db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-6',
    operationId: 'stale-delete', expectedRevision: 6
  }), /revision does not match/);
  assert.equal((await db.listVisible('teacher-A', 'sem_content_plans')).length, 1);
  assert.equal((await db.listTombstones('teacher-A')).length, 0);
  assert.equal((await db.listPendingOperations('teacher-A')).length, 0);
});

test('rejects unsupported record types and malformed revision inputs', async t => {
  const db = setup(); t.after(() => db.close());
  await assert.rejects(db.putRecord({ ...row('bad', 'Bad'), recordType: 'users' }), /unsupported/);
  await assert.rejects(db.putRecord({ ...row('bad', 'Bad'), revision: -1 }), /revision/);
});

test('delete receipt must match the retained tombstone and exact next revision', async t => {
  const db = setup(); t.after(() => db.close());
  await db.putRecord(row('plan-7', 'Receipt check'));
  await db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-7',
    operationId: 'delete-7', expectedRevision: 4
  });
  await assert.rejects(db.acknowledgeDelete({
    accountId: 'teacher-A', operationId: 'delete-7', recordId: 'plan-7',
    recordType: 'sem_content_plans', revision: 6, deleted: true, outcome: 'applied'
  }), /does not match/);
  assert.equal((await db.listPendingOperations('teacher-A')).length, 1);
  assert.equal((await db.listTombstones('teacher-A')).length, 1);
});

test('cloud snapshot does not overwrite an existing local row without conflict metadata', async t => {
  const db = setup(); t.after(() => db.close());
  await db.putRecord(row('plan-8', 'Local unsynced edit', 4));
  const result = await db.applyRemoteSnapshot('teacher-A', 'sem_content_plans', [
    { recordId: 'plan-8', revision: 99, record: { id: 'plan-8', title: 'Remote version' } }
  ]);
  assert.deepEqual(result, { accepted: 0, ignored: 1 });
  const visible = await db.listVisible('teacher-A', 'sem_content_plans');
  assert.equal(visible.length, 1);
  assert.equal(visible[0].record.title, 'Local unsynced edit');
});

test('invalid snapshot clock rejects before any row is committed', async t => {
  let calls = 0;
  const dbName = 'sem-workspace-invalid-clock-' + (++counter);
  const db = createIndexedDbWorkspace({
    indexedDB,
    dbName,
    now: () => (++calls === 1 ? '2026-12-05T00:00:00.000Z' : '0')
  });
  t.after(() => db.close());

  await assert.rejects(db.applyRemoteSnapshot('teacher-A', 'sem_content_plans', [
    { recordId: 'clock-plan-1', revision: 1, record: { id: 'clock-plan-1', title: 'First row' } },
    { recordId: 'clock-plan-2', revision: 1, record: { id: 'clock-plan-2', title: 'Second row' } }
  ]), /clock must return a valid date string/);

  assert.deepEqual(await db.listVisible('teacher-A', 'sem_content_plans'), []);
});

test('read rejects malformed persisted rows instead of silently resolving without a result', async t => {
  const dbName = 'sem-workspace-corrupt-row-' + (++counter);
  const writer = createIndexedDbWorkspace({ indexedDB, dbName });
  await writer.putRecord(row('corrupt-plan', 'Initially valid'));
  await writer.close();

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['records'], 'readwrite');
    tx.objectStore('records').put({
      accountId: 'teacher-A',
      recordType: 'sem_content_plans',
      recordId: 'corrupt-plan',
      revision: 4,
      record: { id: 'corrupt-plan', title: undefined },
      updatedAt: '2026-12-05T00:00:00.000Z'
    });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('corruption setup aborted'));
    tx.onerror = () => reject(tx.error || new Error('corruption setup failed'));
  });
  nativeDb.close();

  const reader = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => reader.close());
  await assert.rejects(
    reader.listVisible('teacher-A', 'sem_content_plans'),
    /Workspace transaction completed without a result|JSON|payload|undefined/i
  );
});

test('all workspace listing paths reject malformed persisted data', async t => {
  const dbName = 'sem-workspace-corrupt-lists-' + (++counter);
  const writer = createIndexedDbWorkspace({ indexedDB, dbName });
  // Opening is lazy; create the database and all stores before raw corruption.
  await writer.putRecord(row('seed-plan', 'Schema seed'));
  await writer.close();

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['records', 'tombstones', 'operations'], 'readwrite');
    tx.objectStore('records').put({
      accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'bad-record',
      revision: 1, record: { title: undefined }, updatedAt: '2026-12-05T00:00:00.000Z'
    });
    tx.objectStore('tombstones').put({
      accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'bad-tombstone',
      expectedRevision: 1, operationId: 'bad-delete', createdAt: '2026-12-05T00:00:00.000Z',
      extra: undefined
    });
    tx.objectStore('operations').put({
      accountId: 'teacher-A', operationId: 'bad-operation', recordType: 'sem_content_plans',
      recordId: 'bad-operation', type: 'delete', expectedRevision: 1, payload: null,
      state: 'pending', attempts: 0, createdAt: '2026-12-05T00:00:00.000Z',
      extra: undefined
    });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('corruption setup aborted'));
    tx.onerror = () => reject(tx.error || new Error('corruption setup failed'));
  });
  nativeDb.close();

  const reader = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => reader.close());
  await assert.rejects(reader.listVisible('teacher-A', 'sem_content_plans'));
  await assert.rejects(reader.listTombstones('teacher-A'));
  await assert.rejects(reader.listPendingOperations('teacher-A'));
});


test('workspace fails closed when browser IndexedDB is unavailable', async () => {
  assert.throws(
    () => createIndexedDbWorkspace({ indexedDB: null }),
    /IndexedDB is not available/
  );
});

test('workspace open failures reject reads and allow a later open attempt', async () => {
  let attempts = 0;
  const db = createIndexedDbWorkspace({
    indexedDB: {
      open() {
        attempts++;
        if (attempts === 1) throw new Error('simulated storage open failure');
        return indexedDB.open('sem-workspace-retry-open-' + counter, 1);
      }
    }
  });
  await assert.rejects(db.listVisible('teacher-A', 'sem_content_plans'), /simulated storage open failure/);
  // The failed open promise must be cleared; a subsequent attempt can recover.
  assert.deepEqual(await db.listVisible('teacher-A', 'sem_content_plans'), []);
  assert.equal(attempts, 2);
  await db.close();
});

test('rejects remote snapshot rows whose record identity does not match the row key', async t => {
  const db = setup(); t.after(() => db.close());
  await assert.rejects(db.applyRemoteSnapshot('teacher-A', 'sem_content_plans', [
    { recordId: 'expected-id', revision: 1, record: { id: 'different-id', title: 'Mismatch' } }
  ]), /remote record.id must match recordId/);
  assert.deepEqual(await db.listVisible('teacher-A', 'sem_content_plans'), []);
});

test('rejects non-JSON workspace records and mismatched record identity', async t => {
  const db = setup(); t.after(() => db.close());
  await assert.rejects(db.putRecord({
    ...row('bad-json', 'Bad JSON'),
    record: { id: 'bad-json', title: undefined }
  }));
  await assert.rejects(db.putRecord({
    ...row('wrong-id', 'Wrong identity'),
    record: { id: 'different-id', title: 'Wrong identity' }
  }), /record.id must match/);
  assert.deepEqual(await db.listVisible('teacher-A', 'sem_content_plans'), []);
});


test('aborted multi-store delete rolls back record, tombstone, and operation together', async t => {
  const db = setup();
  t.after(() => db.close());
  await db.putRecord(row('plan-abort', 'Must remain visible'));

  const originalAdd = IDBObjectStore.prototype.add;
  let injected = false;
  IDBObjectStore.prototype.add = function(value, ...args) {
    const request = originalAdd.call(this, value, ...args);
    if (!injected && this.name === 'operations' && value?.operationId === 'delete-abort') {
      injected = true;
      // Abort after all three writes have been queued but before commit.
      this.transaction.abort();
    }
    return request;
  };

  try {
    await assert.rejects(db.deleteRecord({
      accountId: 'teacher-A',
      recordType: 'sem_content_plans',
      recordId: 'plan-abort',
      operationId: 'delete-abort',
      expectedRevision: 4
    }));
  } finally {
    IDBObjectStore.prototype.add = originalAdd;
  }

  assert.equal(injected, true, 'failure injection must reach the operation write');
  const visible = await db.listVisible('teacher-A', 'sem_content_plans');
  assert.equal(visible.length, 1);
  assert.equal(visible[0].recordId, 'plan-abort');
  assert.equal(visible[0].record.title, 'Must remain visible');
  assert.deepEqual(await db.listTombstones('teacher-A'), []);
  assert.deepEqual(await db.listPendingOperations('teacher-A'), []);
});


test('backup export captures records, tombstones, and pending operations in one account-scoped snapshot', async t => {
  const dbName = 'sem-workspace-backup-' + (++counter);
  const db = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db.close());
  await db.putRecord(row('visible-plan', 'Keep in backup'));
  await db.putRecord(row('deleted-plan', 'Delete before backup'));
  await db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'deleted-plan',
    operationId: 'backup-delete-op', expectedRevision: 4
  });
  await db.putRecord({ ...row('other-account-plan', 'Private to B'), accountId: 'teacher-B' });

  const backup = await db.exportBackup('teacher-A', 'sem-test');
  assert.equal(backup.verified, true);
  assert.equal(backup.envelope.format, 'sem-workspace-backup');
  assert.equal(backup.envelope.formatVersion, 1);
  assert.equal(backup.envelope.accountPartition, 'teacher-A');
  assert.equal(backup.envelope.productVersion, 'sem-test');
  assert.deepEqual(backup.envelope.records.map(item => item.recordId), ['visible-plan']);
  assert.equal(backup.envelope.tombstones.length, 1);
  assert.equal(backup.envelope.tombstones[0].recordId, 'deleted-plan');
  assert.equal(backup.envelope.pendingOperations.length, 1);
  assert.equal(backup.envelope.pendingOperations[0].operationId, 'backup-delete-op');
  assert.deepEqual(backup.envelope.manifest, {
    recordCount: 1, tombstoneCount: 1, pendingOperationCount: 1, hasPendingOperations: true
  });
  assert.equal(backup.envelope.integrity.readBackValidated, true);
  assert.equal(backup.envelope.integrity.algorithm, 'none');
  assert.deepEqual(JSON.parse(backup.serialized), backup.envelope);
});

test('backup export normalizes in-flight delivery state without exporting reusable lease data or mutating storage', async t => {
  const dbName = 'sem-workspace-backup-lease-' + (++counter);
  const db = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db.close());
  await db.putRecord(row('lease-plan', 'Lease plan'));
  await db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'lease-plan',
    operationId: 'lease-delete-op', expectedRevision: 4
  });

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['operations'], 'readwrite');
    const store = tx.objectStore('operations');
    const request = store.get(['teacher-A', 'lease-delete-op']);
    request.onsuccess = () => store.put({
      ...request.result, state: 'in-flight',
      leaseToken: 'do-not-export-this-token',
      leaseUntil: '2026-12-05T01:00:00.000Z'
    });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('lease fixture transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('lease fixture transaction failed'));
  });
  nativeDb.close();

  const backup = await db.exportBackup('teacher-A');
  const exported = backup.envelope.pendingOperations[0];
  assert.equal(exported.state, 'pending');
  assert.equal(Object.hasOwn(exported, 'leaseToken'), false);
  assert.equal(Object.hasOwn(exported, 'leaseUntil'), false);
  assert.equal(backup.serialized.includes('do-not-export-this-token'), false);

  const stored = await db.listPendingOperations('teacher-A');
  assert.equal(stored[0].state, 'in-flight');
  assert.equal(stored[0].leaseToken, 'do-not-export-this-token');
});

test('backup export fails closed on malformed persisted rows instead of silently omitting them', async t => {
  const dbName = 'sem-workspace-backup-corrupt-' + (++counter);
  const db = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db.close());
  await db.putRecord(row('valid-seed', 'Seed'));
  await db.close();

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['records'], 'readwrite');
    tx.objectStore('records').put({
      accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'bad-row',
      revision: -1, record: { id: 'bad-row', title: 'Corrupt revision' },
      updatedAt: '2026-12-05T00:00:00.000Z'
    });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('corruption fixture transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('corruption fixture transaction failed'));
  });
  nativeDb.close();

  const reader = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => reader.close());
  await assert.rejects(reader.exportBackup('teacher-A'), /invalid workspace record/);
});


test('backup export refuses rows whose account partition cannot be established', async t => {
  const dbName = 'sem-workspace-backup-bad-owner-' + (++counter);
  const db = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db.close());
  await db.putRecord(row('valid-seed', 'Seed'));
  await db.close();

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['records'], 'readwrite');
    tx.objectStore('records').put({
      accountId: '', recordType: 'sem_content_plans', recordId: 'unscoped-row',
      revision: 1, record: { id: 'unscoped-row', title: 'Unknown owner' },
      updatedAt: '2026-12-05T00:00:00.000Z'
    });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('bad-owner fixture transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('bad-owner fixture transaction failed'));
  });
  nativeDb.close();

  const reader = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => reader.close());
  await assert.rejects(reader.exportBackup('teacher-A'), /stored accountId is required/);
});


test('backup export rejects a pending delete whose tombstone linkage is missing', async t => {
  const dbName = 'sem-workspace-backup-missing-tombstone-' + (++counter);
  const db = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db.close());
  await db.putRecord(row('missing-tombstone-plan', 'Delete this'));
  await db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans',
    recordId: 'missing-tombstone-plan', operationId: 'missing-tombstone-op',
    expectedRevision: 4
  });
  await db.close();

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['tombstones'], 'readwrite');
    tx.objectStore('tombstones').delete([
      'teacher-A', 'sem_content_plans', 'missing-tombstone-plan'
    ]);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('tombstone fixture transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('tombstone fixture transaction failed'));
  });
  nativeDb.close();

  const reader = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => reader.close());
  await assert.rejects(
    reader.exportBackup('teacher-A'),
    /pending delete without its matching tombstone/
  );
});


test('readSnapshot returns one account-scoped read-only recovery snapshot and strips delivery leases', async t => {
  const dbName = 'sem-workspace-read-snapshot-' + (++counter);
  const db = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db.close());
  await db.putRecord(row('snapshot-visible', 'Visible local plan'));
  await db.putRecord(row('snapshot-deleted', 'Deleted local plan'));
  await db.putRecord({ ...row('foreign-plan', 'Other account'), accountId: 'teacher-B' });
  await db.deleteRecord({
    accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'snapshot-deleted',
    operationId: 'snapshot-delete-op', expectedRevision: 4
  });

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['operations'], 'readwrite');
    const store = tx.objectStore('operations');
    const request = store.get(['teacher-A', 'snapshot-delete-op']);
    request.onsuccess = () => store.put({
      ...request.result, state: 'in-flight',
      leaseToken: 'snapshot-secret-lease',
      leaseUntil: '2026-12-05T01:00:00.000Z'
    });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('snapshot lease fixture aborted'));
    tx.onerror = () => reject(tx.error || new Error('snapshot lease fixture failed'));
  });
  nativeDb.close();

  const snapshot = await db.readSnapshot('teacher-A');
  assert.equal(snapshot.accountPartition, 'teacher-A');
  assert.equal(snapshot.snapshotVersion, 'sem-workspace-indexeddb-v1');
  assert.equal(snapshot.complete, true);
  assert.match(snapshot.capturedAt, /^\\d{4}-\\d{2}-\\d{2}T/);
  assert.deepEqual(snapshot.records.map(x => x.recordId), ['snapshot-visible']);
  assert.equal(snapshot.tombstones.length, 1);
  assert.equal(snapshot.pendingOperations.length, 1);
  assert.equal(snapshot.pendingOperations[0].state, 'pending');
  assert.equal(Object.hasOwn(snapshot.pendingOperations[0], 'leaseToken'), false);
  assert.equal(Object.hasOwn(snapshot.pendingOperations[0], 'leaseUntil'), false);

  const stored = await db.listPendingOperations('teacher-A');
  assert.equal(stored[0].state, 'in-flight');
  assert.equal(stored[0].leaseToken, 'snapshot-secret-lease');
});

test('readSnapshot fails closed when any stored row has an unknown account partition', async t => {
  const dbName = 'sem-workspace-read-snapshot-bad-owner-' + (++counter);
  const db = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => db.close());
  await db.putRecord(row('snapshot-seed', 'Seed'));
  await db.close();

  const nativeDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('could not open test database'));
  });
  await new Promise((resolve, reject) => {
    const tx = nativeDb.transaction(['records'], 'readwrite');
    tx.objectStore('records').put({
      accountId: '', recordType: 'sem_content_plans', recordId: 'unscoped',
      revision: 1, record: { id: 'unscoped' }, updatedAt: '2026-12-05T00:00:00.000Z'
    });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('bad owner fixture aborted'));
    tx.onerror = () => reject(tx.error || new Error('bad owner fixture failed'));
  });
  nativeDb.close();

  const reader = createIndexedDbWorkspace({ indexedDB, dbName });
  t.after(() => reader.close());
  await assert.rejects(reader.readSnapshot('teacher-A'), /stored accountId is required/);
});
