'use strict';

// Pure decision functions for account-scoped migration lease arbitration.
// A caller MUST execute read -> decide -> write in one IndexedDB
// readwrite transaction. These functions do not provide a lock by themselves.

const MAX_LEASE_MS = 120000;
const MIN_LEASE_MS = 1000;

function text(value, field) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    throw new TypeError('Invalid ' + field);
  }
  return value;
}

function integer(value, field, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new TypeError('Invalid ' + field);
  }
  return value;
}

function validateLeaseRecord(record, expectedAccountId) {
  text(expectedAccountId, 'expectedAccountId');
  if (record === null) {
    return Object.freeze({
      version: 1,
      accountId: expectedAccountId,
      migrationId: null,
      holderId: null,
      fence: 0,
      leaseUntil: 0,
      lastFence: 0
    });
  }
  if (!record || typeof record !== 'object' || record.version !== 1 ||
      record.accountId !== expectedAccountId) {
    throw new TypeError('Invalid account-scoped lease record');
  }
  integer(record.lastFence, 'lastFence');
  integer(record.fence, 'fence');
  integer(record.leaseUntil, 'leaseUntil');
  const empty = record.holderId === null && record.migrationId === null;
  const activeShape = typeof record.holderId === 'string' && record.holderId.length > 0 &&
    typeof record.migrationId === 'string' && record.migrationId.length > 0;
  if ((!empty && !activeShape) ||
      (empty && (record.leaseUntil !== 0 || record.fence !== 0)) ||
      (activeShape && (record.fence < 1 || record.fence !== record.lastFence ||
        record.leaseUntil < 1))) {
    throw new TypeError('Invalid lease record shape');
  }
  if (activeShape) {
    text(record.holderId, 'record.holderId');
    text(record.migrationId, 'record.migrationId');
  }
  return Object.freeze({ ...record });
}

function leaseResult(status, record) {
  return Object.freeze({ status, record: Object.freeze({ ...record }) });
}

function decideAcquire(recordInput, request) {
  const accountId = text(request.accountId, 'accountId');
  const migrationId = text(request.migrationId, 'migrationId');
  const holderId = text(request.holderId, 'holderId');
  const now = integer(request.now, 'now');
  const duration = integer(request.durationMs, 'durationMs', MIN_LEASE_MS);
  if (duration > MAX_LEASE_MS || now + duration > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Lease duration or expiry is out of bounds');
  }
  const record = validateLeaseRecord(recordInput, accountId);
  const active = record.holderId !== null && record.leaseUntil > now;

  if (active) {
    if (record.holderId === holderId && record.migrationId === migrationId) {
      return leaseResult('already_held', record);
    }
    return leaseResult('busy', record);
  }

  if (record.lastFence === Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Fencing counter exhausted; fail closed');
  }
  const fence = record.lastFence + 1;
  return leaseResult('acquired', {
    version: 1,
    accountId,
    migrationId,
    holderId,
    fence,
    leaseUntil: now + duration,
    lastFence: fence
  });
}

function decideRenew(recordInput, request) {
  const accountId = text(request.accountId, 'accountId');
  const migrationId = text(request.migrationId, 'migrationId');
  const holderId = text(request.holderId, 'holderId');
  const fence = integer(request.fence, 'fence', 1);
  const now = integer(request.now, 'now');
  const duration = integer(request.durationMs, 'durationMs', MIN_LEASE_MS);
  if (duration > MAX_LEASE_MS || now + duration > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Lease duration or expiry is out of bounds');
  }
  const record = validateLeaseRecord(recordInput, accountId);
  if (record.holderId !== holderId || record.migrationId !== migrationId ||
      record.fence !== fence || record.leaseUntil <= now) {
    return leaseResult('stale', record);
  }
  return leaseResult('renewed', { ...record, leaseUntil: now + duration });
}

function decideRelease(recordInput, request) {
  const accountId = text(request.accountId, 'accountId');
  const migrationId = text(request.migrationId, 'migrationId');
  const holderId = text(request.holderId, 'holderId');
  const fence = integer(request.fence, 'fence', 1);
  const now = integer(request.now, 'now');
  const record = validateLeaseRecord(recordInput, accountId);
  if (record.holderId !== holderId || record.migrationId !== migrationId ||
      record.fence !== fence || record.leaseUntil <= now) {
    return leaseResult('stale', record);
  }
  return leaseResult('released', {
    version: 1,
    accountId,
    migrationId: null,
    holderId: null,
    fence: 0,
    leaseUntil: 0,
    lastFence: record.lastFence
  });
}

function checkFence(recordInput, request) {
  const accountId = text(request.accountId, 'accountId');
  const migrationId = text(request.migrationId, 'migrationId');
  const holderId = text(request.holderId, 'holderId');
  const fence = integer(request.fence, 'fence', 1);
  const now = integer(request.now, 'now');
  if (recordInput !== null && recordInput && recordInput.accountId !== accountId) {
    return false;
  }
  const record = validateLeaseRecord(recordInput, accountId);
  return record.holderId === holderId && record.migrationId === migrationId &&
    record.fence === fence && record.leaseUntil > now;
}

module.exports = {
  MAX_LEASE_MS,
  MIN_LEASE_MS,
  validateLeaseRecord,
  decideAcquire,
  decideRenew,
  decideRelease,
  checkFence
};
