'use strict';
const { test, expect } = require('@playwright/test');

function record(recordId, title, revision = 4, accountId = 'teacher-A') {
  return {
    accountId,
    recordType: 'sem_content_plans',
    recordId,
    revision,
    record: { id: recordId, title }
  };
}

test('two real tabs cannot both delete the same workspace revision', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([
    first.goto('http://127.0.0.1:4173'),
    second.goto('http://127.0.0.1:4173')
  ]);
  const dbName = 'sem-workspace-race-' + Date.now();
  await first.evaluate(async ({ dbName, row }) => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    await workspace.putRecord(row);
  }, { dbName, row: record('shared-plan', 'Shared plan') });

  const inputFor = operationId => ({
    accountId: 'teacher-A',
    recordType: 'sem_content_plans',
    recordId: 'shared-plan',
    operationId,
    expectedRevision: 4
  });
  const outcomes = await Promise.all([
    first.evaluate(async ({ dbName, input }) => {
      const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
      try { return { ok: true, value: await workspace.deleteRecord(input) }; }
      catch (error) { return { ok: false, message: error.message }; }
    }, { dbName, input: inputFor('delete-from-tab-one') }),
    second.evaluate(async ({ dbName, input }) => {
      const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
      try { return { ok: true, value: await workspace.deleteRecord(input) }; }
      catch (error) { return { ok: false, message: error.message }; }
    }, { dbName, input: inputFor('delete-from-tab-two') })
  ]);
  expect(outcomes.filter(item => item.ok)).toHaveLength(1);
  expect(outcomes.filter(item => !item.ok)).toHaveLength(1);

  const state = await second.evaluate(async dbName => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    return {
      visible: await workspace.listVisible('teacher-A', 'sem_content_plans'),
      tombstones: await workspace.listTombstones('teacher-A'),
      pending: await workspace.listPendingOperations('teacher-A')
    };
  }, dbName);
  expect(state.visible).toHaveLength(0);
  expect(state.tombstones).toHaveLength(1);
  expect(state.pending).toHaveLength(1);
  await context.close();
});

test('workspace tombstone survives a real reload and blocks a newer stale cloud row', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173');
  const dbName = 'sem-workspace-reload-' + Date.now();
  await page.evaluate(async ({ dbName, row }) => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    await workspace.putRecord(row);
    await workspace.deleteRecord({
      accountId: row.accountId,
      recordType: row.recordType,
      recordId: row.recordId,
      operationId: 'delete-before-reload',
      expectedRevision: row.revision
    });
  }, { dbName, row: record('reload-plan', 'Deleted before reload') });

  await page.reload();
  const result = await page.evaluate(async dbName => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    const snapshot = await workspace.applyRemoteSnapshot('teacher-A', 'sem_content_plans', [
      { recordId: 'reload-plan', revision: 999, record: { id: 'reload-plan', title: 'Stale cloud resurrection' } }
    ]);
    return {
      snapshot,
      visible: await workspace.listVisible('teacher-A', 'sem_content_plans'),
      tombstones: await workspace.listTombstones('teacher-A'),
      pending: await workspace.listPendingOperations('teacher-A')
    };
  }, dbName);
  expect(result.snapshot).toEqual({ accepted: 0, ignored: 1 });
  expect(result.visible).toHaveLength(0);
  expect(result.tombstones).toHaveLength(1);
  expect(result.pending).toHaveLength(1);
  await context.close();
});

test('acknowledging a workspace delete retains its tombstone across tabs', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([
    first.goto('http://127.0.0.1:4173'),
    second.goto('http://127.0.0.1:4173')
  ]);
  const dbName = 'sem-workspace-ack-' + Date.now();
  await first.evaluate(async ({ dbName, row }) => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    await workspace.putRecord(row);
    await workspace.deleteRecord({
      accountId: row.accountId,
      recordType: row.recordType,
      recordId: row.recordId,
      operationId: 'delete-ack-plan',
      expectedRevision: row.revision
    });
  }, { dbName, row: record('ack-plan', 'Acknowledged delete') });

  const acknowledged = await second.evaluate(async dbName => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    return workspace.acknowledgeDelete({
      accountId: 'teacher-A',
      operationId: 'delete-ack-plan',
      recordType: 'sem_content_plans',
      recordId: 'ack-plan',
      revision: 5,
      deleted: true,
      outcome: 'replayed'
    });
  }, dbName);
  expect(acknowledged.tombstoneRetained).toBeTruthy();

  const finalState = await first.evaluate(async dbName => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    const snapshot = await workspace.applyRemoteSnapshot('teacher-A', 'sem_content_plans', [
      { recordId: 'ack-plan', revision: 1000, record: { id: 'ack-plan', title: 'Late stale snapshot' } }
    ]);
    return {
      snapshot,
      visible: await workspace.listVisible('teacher-A', 'sem_content_plans'),
      tombstones: await workspace.listTombstones('teacher-A'),
      pending: await workspace.listPendingOperations('teacher-A')
    };
  }, dbName);
  expect(finalState.snapshot).toEqual({ accepted: 0, ignored: 1 });
  expect(finalState.visible).toHaveLength(0);
  expect(finalState.tombstones).toHaveLength(1);
  expect(finalState.pending).toHaveLength(0);
  await context.close();
});

test('workspace connection releases its database handle for a later version upgrade', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([
    first.goto('http://127.0.0.1:4173'),
    second.goto('http://127.0.0.1:4173')
  ]);
  const dbName = 'sem-workspace-versionchange-' + Date.now();

  await first.evaluate(async dbName => {
    window.workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    await window.workspace.putRecord({
      accountId: 'teacher-A',
      recordType: 'sem_content_plans',
      recordId: 'version-plan',
      revision: 1,
      record: { id: 'version-plan', title: 'Version-change test' }
    });
  }, dbName);

  const upgraded = await second.evaluate(dbName => new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 2);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('upgradeProbe');
    };
    request.onsuccess = () => {
      const db = request.result;
      const result = { version: db.version, hasProbe: db.objectStoreNames.contains('upgradeProbe') };
      db.close();
      resolve(result);
    };
    request.onerror = () => reject(request.error || new Error('version upgrade failed'));
  }), dbName);

  expect(upgraded).toEqual({ version: 2, hasProbe: true });

  const reopened = await first.evaluate(dbName => new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 2);
    request.onsuccess = () => {
      const db = request.result;
      resolve(db.version);
      db.close();
    };
    request.onerror = () => reject(request.error || new Error('reopen after version change failed'));
  }), dbName);
  expect(reopened).toBe(2);
  await context.close();
});

test('two real tabs read an atomic recovery snapshot while workspace deletes race', async ({ browser }) => {
  const context = await browser.newContext();
  const writerPage = await context.newPage();
  const readerPage = await context.newPage();
  await Promise.all([
    writerPage.goto('http://127.0.0.1:4173'),
    readerPage.goto('http://127.0.0.1:4173')
  ]);

  const dbName = 'sem-workspace-snapshot-race-' + Date.now();
  const ids = Array.from({ length: 40 }, (_, index) => 'race-plan-' + index);
  await writerPage.evaluate(async ({ dbName, ids }) => {
    const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
    await Promise.all(ids.map(recordId => workspace.putRecord({
      accountId: 'teacher-A',
      recordType: 'sem_content_plans',
      recordId,
      revision: 4,
      record: { id: recordId, title: 'Concurrent snapshot fixture' }
    })));
  }, { dbName, ids });

  const [deleteResults, snapshot] = await Promise.all([
    writerPage.evaluate(async ({ dbName, ids }) => {
      const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
      return Promise.all(ids.map((recordId, index) => workspace.deleteRecord({
        accountId: 'teacher-A',
        recordType: 'sem_content_plans',
        recordId,
        operationId: 'race-delete-' + index,
        expectedRevision: 4
      })));
    }, { dbName, ids }),
    readerPage.evaluate(async dbName => {
      const workspace = window.SEMWorkspace.createIndexedDbWorkspace({ dbName });
      return workspace.readSnapshot('teacher-A');
    }, dbName)
  ]);

  expect(deleteResults).toHaveLength(ids.length);
  expect(snapshot.accountPartition).toBe('teacher-A');
  expect(snapshot.complete).toBe(true);

  const visibleIds = new Set(snapshot.records.map(row => row.recordId));
  const tombstonesById = new Map(snapshot.tombstones.map(row => [row.recordId, row]));
  const operationsById = new Map(snapshot.pendingOperations.map(row => [row.recordId, row]));

  for (const recordId of ids) {
    const isVisible = visibleIds.has(recordId);
    const tombstone = tombstonesById.get(recordId);
    const operation = operationsById.get(recordId);

    // Every row must represent either the complete pre-delete state or the
    // complete post-delete state; a mixed/partial triple is never a valid snapshot.
    if (isVisible) {
      expect(tombstone, recordId + ' must not have a tombstone while visible').toBeUndefined();
      expect(operation, recordId + ' must not have a delete operation while visible').toBeUndefined();
    } else {
      expect(tombstone, recordId + ' must be represented by a tombstone').toBeTruthy();
      expect(operation, recordId + ' must retain its pending delete operation').toBeTruthy();
      expect(operation.type).toBe('delete');
      expect(operation.operationId).toBe(tombstone.operationId);
      expect(operation.expectedRevision).toBe(tombstone.expectedRevision);
    }
  }

  expect(visibleIds.size + tombstonesById.size).toBe(ids.length);
  expect(snapshot.pendingOperations).toHaveLength(tombstonesById.size);
  await context.close();
});
