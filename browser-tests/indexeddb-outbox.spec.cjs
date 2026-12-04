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