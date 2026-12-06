'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_LEASE_MS,
  decideAcquire,
  decideRenew,
  decideRelease,
  checkFence
} = require('../test-online/SEM-Studio-Online/sync-migration-lease.cjs');

const accountId = 'account-A';
const migrationId = 'migration-A';
const base = { accountId, migrationId, holderId: 'tab-1', now: 10000, durationMs: 30000 };

function acquire(holderId = 'tab-1', id = migrationId, now = 10000, record = null) {
  return decideAcquire(record, { ...base, holderId, migrationId: id, now });
}

test('first tab acquires an account lease with a monotonic fencing token', () => {
  const result = acquire();
  assert.equal(result.status, 'acquired');
  assert.equal(result.record.fence, 1);
  assert.equal(result.record.lastFence, 1);
  assert.equal(result.record.leaseUntil, 40000);
});

test('a competing tab cannot acquire an unexpired account lease', () => {
  const first = acquire();
  const second = acquire('tab-2', 'migration-B', 11000, first.record);
  assert.equal(second.status, 'busy');
  assert.equal(second.record.holderId, 'tab-1');
  assert.equal(second.record.fence, 1);
});

test('same tab and migration acquisition is idempotent and does not silently extend lease', () => {
  const first = acquire();
  const again = acquire('tab-1', migrationId, 12000, first.record);
  assert.equal(again.status, 'already_held');
  assert.deepEqual(again.record, first.record);
});

test('expired lease can be acquired by another tab with a higher fencing token', () => {
  const first = acquire();
  const second = acquire('tab-2', 'migration-B', 40000, first.record);
  assert.equal(second.status, 'acquired');
  assert.equal(second.record.fence, 2);
  assert.equal(second.record.lastFence, 2);
});

test('old holder is fenced out after another tab takes over', () => {
  const first = acquire();
  const second = acquire('tab-2', 'migration-B', 40000, first.record);
  assert.equal(checkFence(second.record, {
    accountId, migrationId, holderId: 'tab-1', fence: 1, now: 40001
  }), false);
  assert.equal(checkFence(second.record, {
    accountId, migrationId: 'migration-B', holderId: 'tab-2', fence: 2, now: 40001
  }), true);
});

test('renewal requires the current holder, migration, fence and unexpired lease', () => {
  const first = acquire();
  const renewed = decideRenew(first.record, {
    accountId, migrationId, holderId: 'tab-1', fence: 1, now: 20000, durationMs: 30000
  });
  assert.equal(renewed.status, 'renewed');
  assert.equal(renewed.record.leaseUntil, 50000);
  const stale = decideRenew(first.record, {
    accountId, migrationId, holderId: 'tab-2', fence: 1, now: 20000, durationMs: 30000
  });
  assert.equal(stale.status, 'stale');
});

test('an expired holder cannot renew or release its lease', () => {
  const first = acquire();
  const request = { accountId, migrationId, holderId: 'tab-1', fence: 1, now: 40000, durationMs: 30000 };
  assert.equal(decideRenew(first.record, request).status, 'stale');
  assert.equal(decideRelease(first.record, request).status, 'stale');
});

test('release preserves fencing history so stale holders cannot regain authority', () => {
  const first = acquire();
  const released = decideRelease(first.record, {
    accountId, migrationId, holderId: 'tab-1', fence: 1, now: 20000
  });
  assert.equal(released.status, 'released');
  assert.equal(released.record.lastFence, 1);
  const next = acquire('tab-2', 'migration-B', 21000, released.record);
  assert.equal(next.record.fence, 2);
});

test('account mismatch and malformed persisted records fail closed', () => {
  const first = acquire();
  assert.throws(() => decideAcquire(first.record, {
    ...base, accountId: 'account-B', holderId: 'tab-2'
  }));
  assert.throws(() => decideAcquire({
    version: 1, accountId, migrationId, holderId: 'tab-1',
    fence: 0, leaseUntil: 50000, lastFence: 0
  }, { ...base, holderId: 'tab-2' }));
  assert.throws(() => decideAcquire({
    version: 1, accountId, migrationId: 'm'.repeat(257), holderId: 'tab-1',
    fence: 1, leaseUntil: 50000, lastFence: 1
  }, base), /record.migrationId/);
  assert.throws(() => decideAcquire({
    version: 1, accountId, migrationId, holderId: 'h'.repeat(257),
    fence: 1, leaseUntil: 50000, lastFence: 1
  }, base), /record.holderId/);
});

test('inconsistent released and active fencing records fail closed', () => {
  assert.throws(() => decideAcquire({
    version: 1, accountId, migrationId: null, holderId: null,
    fence: 3, leaseUntil: 0, lastFence: 3
  }, base));
  assert.throws(() => decideAcquire({
    version: 1, accountId, migrationId, holderId: 'tab-1',
    fence: 1, leaseUntil: 50000, lastFence: 2
  }, base));
});

test('lease duration and counter bounds fail closed', () => {
  assert.throws(() => decideAcquire(null, { ...base, durationMs: MAX_LEASE_MS + 1 }));
  assert.throws(() => decideAcquire({
    version: 1, accountId, migrationId: null, holderId: null,
    fence: 0, leaseUntil: 0, lastFence: Number.MAX_SAFE_INTEGER
  }, base), /counter exhausted/);
});

test('fence checks reject wrong account, tab, migration, token and expiry', () => {
  const first = acquire();
  const request = { accountId, migrationId, holderId: 'tab-1', fence: 1, now: 11000 };
  assert.equal(checkFence(first.record, request), true);
  assert.equal(checkFence(first.record, { ...request, accountId: 'account-B' }), false);
  assert.equal(checkFence(first.record, { ...request, holderId: 'tab-2' }), false);
  assert.equal(checkFence(first.record, { ...request, migrationId: 'migration-B' }), false);
  assert.equal(checkFence(first.record, { ...request, fence: 2 }), false);
  assert.equal(checkFence(first.record, { ...request, now: 40000 }), false);
});
