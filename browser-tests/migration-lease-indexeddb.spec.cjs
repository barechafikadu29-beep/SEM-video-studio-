'use strict';

const { test, expect } = require('@playwright/test');

test('two real tabs race for one account lease and exactly one wins', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([first.goto('http://127.0.0.1:4173'), second.goto('http://127.0.0.1:4173')]);
  const dbName = 'sem-migration-lease-prototype-race-' + Date.now();
  const outcomes = await Promise.all([
    first.evaluate(async dbName => {
      const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({ dbName, now: () => 10000 });
      const result = await adapter.acquire({ accountId: 'account-A', migrationId: 'migration-1', holderId: 'tab-1', durationMs: 30000 });
      return result.status;
    }, dbName),
    second.evaluate(async dbName => {
      const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({ dbName, now: () => 10000 });
      const result = await adapter.acquire({ accountId: 'account-A', migrationId: 'migration-2', holderId: 'tab-2', durationMs: 30000 });
      return result.status;
    }, dbName)
  ]);
  expect(outcomes.filter(status => status === 'acquired')).toHaveLength(1);
  expect(outcomes.filter(status => status === 'busy')).toHaveLength(1);
  await context.close();
});

test('account leases are independent but migration IDs within one account compete', async ({ browser }) => {
  const context = await browser.newContext();
  const one = await context.newPage();
  const two = await context.newPage();
  await Promise.all([one.goto('http://127.0.0.1:4173'), two.goto('http://127.0.0.1:4173')]);
  const dbName = 'sem-migration-lease-prototype-accounts-' + Date.now();
  const result = await one.evaluate(async dbName => {
    const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({ dbName, now: () => 1000 });
    const a = await adapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-A', durationMs: 30000 });
    const b = await adapter.acquire({ accountId: 'B', migrationId: 'm2', holderId: 'tab-B', durationMs: 30000 });
    const c = await adapter.acquire({ accountId: 'A', migrationId: 'm3', holderId: 'tab-C', durationMs: 30000 });
    return [a.status, b.status, c.status];
  }, dbName);
  expect(result).toEqual(['acquired', 'acquired', 'busy']);
  await context.close();
});

test('expired lease takeover fences old tab from protected migration writes', async ({ browser }) => {
  const context = await browser.newContext();
  const oldTab = await context.newPage();
  const newTab = await context.newPage();
  await Promise.all([oldTab.goto('http://127.0.0.1:4173'), newTab.goto('http://127.0.0.1:4173')]);
  const dbName = 'sem-migration-lease-prototype-takeover-' + Date.now();
  const first = await oldTab.evaluate(async dbName => {
    const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({ dbName, now: () => 1000 });
    const lease = await adapter.acquire({ accountId: 'A', migrationId: 'old-migration', holderId: 'old-tab', durationMs: 1000 });
    window.oldMigrationAdapter = adapter;
    window.oldLeaseProof = { accountId: 'A', migrationId: 'old-migration', holderId: 'old-tab', fence: lease.record.fence };
    return lease.record.fence;
  }, dbName);
  const next = await newTab.evaluate(async dbName => {
    const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({ dbName, now: () => 2000 });
    const lease = await adapter.acquire({ accountId: 'A', migrationId: 'new-migration', holderId: 'new-tab', durationMs: 5000 });
    window.newMigrationAdapter = adapter;
    window.newLeaseProof = { accountId: 'A', migrationId: 'new-migration', holderId: 'new-tab', fence: lease.record.fence };
    return lease.record.fence;
  }, dbName);
  expect(next).toBe(first + 1);

  const stale = await oldTab.evaluate(async () => window.oldMigrationAdapter.commitProtectedStage(
    window.oldLeaseProof,
    { accountId: 'A', migrationId: 'old-migration', stageId: 'captured', payload: 'stale' }
  ));
  const current = await newTab.evaluate(async () => window.newMigrationAdapter.commitProtectedStage(
    window.newLeaseProof,
    { accountId: 'A', migrationId: 'new-migration', stageId: 'captured', payload: 'current' }
  ));
  expect(stale).toEqual({ committed: false, status: 'stale_lease' });
  expect(current.committed).toBe(true);
  const rows = await newTab.evaluate(async () => window.newMigrationAdapter.readProtectedStages('A', 'new-migration'));
  expect(rows).toHaveLength(1);
  expect(rows[0].payload).toBe('current');
  await context.close();
});

test('transaction abort does not report a stage commit', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173');
  const result = await page.evaluate(async () => {
    const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({
      dbName: 'sem-migration-lease-prototype-abort-' + Date.now(),
      now: () => 1000
    });
    const lease = await adapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 30000 });
    let rejected = false;
    try {
      await adapter.commitProtectedStage(
        { accountId: 'A', migrationId: 'm1', holderId: 'tab-1', fence: lease.record.fence },
        { accountId: 'A', migrationId: 'm1', stageId: 'not-cloneable', value: () => 1 }
      );
    } catch (_) { rejected = true; }
    return { rejected, rows: await adapter.readProtectedStages('A', 'm1') };
  });
  expect(result.rejected).toBe(true);
  expect(result.rows).toHaveLength(0);
  await context.close();
});

test('database versionchange closes adapter connection for upgrade', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([first.goto('http://127.0.0.1:4173'), second.goto('http://127.0.0.1:4173')]);
  const dbName = 'sem-migration-lease-prototype-upgrade-' + Date.now();
  await first.evaluate(async dbName => {
    window.leaseAdapter = window.SEMMigrationLease.createIndexedDbMigrationLease({ dbName, now: () => 1000 });
    await window.leaseAdapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 30000 });
  }, dbName);
  const upgrade = await second.evaluate(dbName => new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 2);
    request.onupgradeneeded = () => request.result.createObjectStore('upgradeProbe');
    request.onsuccess = () => {
      const db = request.result;
      const result = { version: db.version, hasProbe: db.objectStoreNames.contains('upgradeProbe') };
      db.close();
      resolve(result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('adapter did not close on versionchange'));
  }), dbName);
  expect(upgrade).toEqual({ version: 2, hasProbe: true });
  await context.close();
});

test('a crashed tab leaves an expiring lease that a restarted tab safely reclaims', async ({ browser }) => {
  const context = await browser.newContext();
  const crashedTab = await context.newPage();
  await crashedTab.goto('http://127.0.0.1:4173');
  const dbName = 'sem-migration-lease-prototype-crash-recovery-' + Date.now();

  const oldFence = await crashedTab.evaluate(async dbName => {
    const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({
      dbName,
      now: () => 1000
    });
    const lease = await adapter.acquire({
      accountId: 'account-A',
      migrationId: 'migration-before-crash',
      holderId: 'crashed-tab',
      durationMs: 1000
    });
    return lease.record.fence;
  }, dbName);
  expect(oldFence).toBe(1);

  // Closing the page terminates its JavaScript context and closes its IndexedDB
  // connection without calling adapter.release(), simulating an abrupt tab exit.
  await crashedTab.close();

  const restartedTab = await context.newPage();
  await restartedTab.goto('http://127.0.0.1:4173');
  const recovery = await restartedTab.evaluate(async dbName => {
    const adapter = window.SEMMigrationLease.createIndexedDbMigrationLease({
      dbName,
      now: () => 2000
    });
    const takeover = await adapter.acquire({
      accountId: 'account-A',
      migrationId: 'migration-after-restart',
      holderId: 'restarted-tab',
      durationMs: 5000
    });
    const staleWrite = await adapter.commitProtectedStage(
      {
        accountId: 'account-A',
        migrationId: 'migration-before-crash',
        holderId: 'crashed-tab',
        fence: 1
      },
      {
        accountId: 'account-A',
        migrationId: 'migration-before-crash',
        stageId: 'after-crash',
        payload: 'must-not-commit'
      }
    );
    const currentWrite = await adapter.commitProtectedStage(
      {
        accountId: 'account-A',
        migrationId: 'migration-after-restart',
        holderId: 'restarted-tab',
        fence: takeover.record.fence
      },
      {
        accountId: 'account-A',
        migrationId: 'migration-after-restart',
        stageId: 'recovered',
        payload: 'recovered-safely'
      }
    );
    return {
      status: takeover.status,
      fence: takeover.record.fence,
      staleWrite,
      currentWrite,
      oldMigrationRows: await adapter.readProtectedStages('account-A', 'migration-before-crash'),
      recoveredRows: await adapter.readProtectedStages('account-A', 'migration-after-restart')
    };
  }, dbName);

  expect(recovery.status).toBe('acquired');
  expect(recovery.fence).toBe(oldFence + 1);
  expect(recovery.staleWrite).toEqual({ committed: false, status: 'stale_lease' });
  expect(recovery.currentWrite.committed).toBe(true);
  expect(recovery.oldMigrationRows).toHaveLength(0);
  expect(recovery.recoveredRows).toHaveLength(1);
  expect(recovery.recoveredRows[0].payload).toBe('recovered-safely');
  await context.close();
});
