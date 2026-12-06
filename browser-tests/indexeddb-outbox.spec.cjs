'use strict';
const { test, expect } = require('@playwright/test');

const operation = {
  operationId: 'browser-op-1',
  accountId: 'browser-teacher',
  recordId: 'browser-script-1',
  recordType: 'sem_scripts',
  type: 'upsert',
  expectedRevision: 1,
  payload: { title: 'Browser test lesson' }
};

test('two real browser tabs cannot claim the same pending operation', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([first.goto('http://127.0.0.1:4173'), second.goto('http://127.0.0.1:4173')]);
  const dbName = 'sem-browser-concurrency-' + Date.now();
  await first.evaluate(async ({ dbName, operation }) => {
    const outbox = window.SEMOutbox.createIndexedDbOutbox({ dbName, leaseMs: 1000 });
    await outbox.enqueue(operation);
  }, { dbName, operation });
  const claims = await Promise.all([
    first.evaluate(async dbName => (await window.SEMOutbox.createIndexedDbOutbox({ dbName }).claimNext('browser-teacher')).operation, dbName),
    second.evaluate(async dbName => (await window.SEMOutbox.createIndexedDbOutbox({ dbName }).claimNext('browser-teacher')).operation, dbName)
  ]);
  expect(claims.filter(Boolean)).toHaveLength(1);
  await context.close();
});

test('closed worker lease is reclaimed and stale acknowledgement is rejected', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  await first.goto('http://127.0.0.1:4173');
  const dbName = 'sem-browser-recovery-' + Date.now();
  const original = await first.evaluate(async ({ dbName, operation }) => {
    const outbox = window.SEMOutbox.createIndexedDbOutbox({ dbName, leaseMs: 1000 });
    await outbox.enqueue(operation);
    return (await outbox.claimNext('browser-teacher')).operation;
  }, { dbName, operation });
  await first.close();
  await new Promise(resolve => setTimeout(resolve, 1150));
  const second = await context.newPage();
  await second.goto('http://127.0.0.1:4173');
  const result = await second.evaluate(async ({ dbName, original }) => {
    const outbox = window.SEMOutbox.createIndexedDbOutbox({ dbName, leaseMs: 1000 });
    const reclaimed = (await outbox.claimNext('browser-teacher')).operation;
    const stale = await outbox.acknowledge('browser-teacher', reclaimed.operationId, original.leaseToken, {
      operationId: reclaimed.operationId, accountId: reclaimed.accountId,
      recordType: reclaimed.recordType, recordId: reclaimed.recordId,
      revision: 2, outcome: 'applied', deleted: false
    });
    return { attempts: reclaimed.attempts, changedToken: reclaimed.leaseToken !== original.leaseToken, stale };
  }, { dbName, original });
  expect(result.attempts).toBe(2);
  expect(result.changedToken).toBeTruthy();
  expect(result.stale).toEqual({ acknowledged: false, reason: 'lease-mismatch' });
  await context.close();
});

test('pending operation survives a real page reload without duplication', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173');
  const dbName = 'sem-browser-reload-' + Date.now();
  const queued = await page.evaluate(async ({ dbName, operation }) => {
    const outbox = window.SEMOutbox.createIndexedDbOutbox({ dbName });
    return outbox.enqueue(operation);
  }, { dbName, operation });
  await page.reload();
  const afterReload = await page.evaluate(async ({ dbName, operation }) => {
    const outbox = window.SEMOutbox.createIndexedDbOutbox({ dbName });
    const rows = await outbox.list('browser-teacher');
    const duplicate = await outbox.enqueue(operation);
    return { rows, duplicateInserted: duplicate.inserted };
  }, { dbName, operation });
  expect(queued.inserted).toBeTruthy();
  expect(afterReload.rows).toHaveLength(1);
  expect(afterReload.rows[0].operationId).toBe(operation.operationId);
  expect(afterReload.duplicateInserted).toBeFalsy();
  await context.close();
});


test('a blocked version upgrade waits for the old tab to close', async ({ browser }) => {
  const context = await browser.newContext();
  const oldPage = await context.newPage();
  const newPage = await context.newPage();
  await Promise.all([
    oldPage.goto('http://127.0.0.1:4173'),
    newPage.goto('http://127.0.0.1:4173')
  ]);
  const dbName = 'sem-browser-upgrade-' + Date.now();
  await oldPage.evaluate(async dbName => {
    window.legacyConnection = await new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => {};
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }, dbName);
  await newPage.evaluate(dbName => {
    window.blockedSeen = new Promise(resolve => {
      const outbox = window.SEMOutbox.createIndexedDbOutbox({
        dbName,
        dbVersion: 2,
        onBlocked: () => resolve(true)
      });
      window.upgradePromise = outbox.list('browser-teacher');
    });
  }, dbName);
  const blocked = await newPage.evaluate(() => window.blockedSeen);
  expect(blocked).toBeTruthy();
  await oldPage.evaluate(() => window.legacyConnection.close());
  const upgraded = await newPage.evaluate(async () => {
    await window.upgradePromise;
    return true;
  });
  expect(upgraded).toBeTruthy();
  await context.close();
});
