'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSyncSessionFence } = require('../test-online/SEM-Studio-Online/sync-session-fence.cjs');

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

test('session tokens are bound to one user and generation', () => {
  const fence = createSyncSessionFence('user-A');
  const tokenA = fence.capture();
  assert.equal(fence.isCurrent(tokenA), true);
  const tokenB = fence.activate('user-B');
  assert.equal(fence.isCurrent(tokenA), false);
  assert.equal(fence.isCurrent(tokenB), true);
});

test('pause invalidates callbacks immediately and waits for pending work to settle', async () => {
  const fence = createSyncSessionFence('user-A');
  const token = fence.capture();
  const gate = deferred();
  let completed = false;
  const task = fence.run(token, async () => {
    await gate.promise;
    completed = true;
  });
  await Promise.resolve();
  const draining = fence.pauseAndDrain();
  assert.equal(fence.isCurrent(token), false);
  await assert.rejects(fence.run(token, () => {}), /stale or paused/);
  let drained = false;
  draining.then(() => { drained = true; });
  await Promise.resolve();
  assert.equal(drained, false);
  gate.resolve();
  await task;
  assert.deepEqual(await draining, { drained: true, pending: 0 });
  assert.equal(completed, true);
});

test('a new account cannot activate until old account tasks have drained', async () => {
  const fence = createSyncSessionFence('user-A');
  const tokenA = fence.capture();
  const gate = deferred();
  const task = fence.run(tokenA, () => gate.promise);
  await Promise.resolve();
  const draining = fence.pauseAndDrain();
  assert.throws(() => fence.activate('user-B'), /pending/);
  gate.resolve('finished');
  await task;
  await draining;
  const tokenB = fence.activate('user-B');
  assert.equal(tokenB.userId, 'user-B');
  assert.equal(fence.isCurrent(tokenA), false);
  assert.equal(fence.isCurrent(tokenB), true);
});

test('task callback is not invoked when its session was fenced before execution', async () => {
  const fence = createSyncSessionFence('user-A');
  const token = fence.capture();
  let invoked = false;
  const pending = fence.run(token, () => { invoked = true; });
  await fence.pauseAndDrain();
  await assert.rejects(pending, /session changed before task start/);
  assert.equal(invoked, false);
});

test('inactive fence rejects capture and invalid session identifiers', () => {
  const fence = createSyncSessionFence();
  assert.throws(() => fence.capture(), /not active/);
  assert.throws(() => fence.activate('  '), /non-empty/);
});
