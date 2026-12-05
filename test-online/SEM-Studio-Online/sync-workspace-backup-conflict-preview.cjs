'use strict';

// Pure, read-only comparison of a validated SEM workspace backup with a
// caller-supplied complete destination snapshot. No IndexedDB or network use.
const { validateBackup, FORMAT_VERSION } = require('./sync-workspace-backup-validator.cjs');
const RECORD_TYPES = new Set([
  'sem_scripts', 'sem_content_plans', 'sem_media_assets', 'sem_approval_items'
]);
const RECORD_KEYS = ['accountId', 'recordType', 'recordId', 'revision', 'record', 'updatedAt'];
const TOMBSTONE_KEYS = ['accountId', 'recordType', 'recordId', 'operationId', 'expectedRevision', 'createdAt'];
const OPERATION_KEYS = ['accountId', 'operationId', 'recordType', 'recordId', 'type', 'expectedRevision', 'payload', 'state', 'attempts', 'createdAt'];
const OPERATION_STATES = new Set(['pending', 'retry', 'in-flight', 'blocked']);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function requiredText(value, field) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
    throw new TypeError(field + ' must be a non-empty, unpadded string');
  }
  return value;
}
function validRevision(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(field + ' must be a non-negative safe integer');
  }
}
function validTimestamp(value, field) {
  if (typeof value !== 'string') throw new TypeError(field + ' must be a timestamp string');
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match) throw new TypeError(field + ' must be a valid timestamp');
  const [, y, m, d, hh, mm, ss] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const hour = Number(hh), minute = Number(mm), second = Number(ss);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1] ||
      hour > 23 || minute > 59 || second > 59 || !Number.isFinite(Date.parse(value))) {
    throw new TypeError(field + ' must be a valid timestamp');
  }
}
function onlyKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new TypeError(label + ' contains unsupported field: ' + key);
  }
}
function canonicalValue(value, stack = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object') throw new TypeError('Destination snapshot contains a non-JSON value');
  if (stack.has(value)) throw new TypeError('Destination snapshot contains a circular value');
  stack.add(value);
  let result;
  if (Array.isArray(value)) {
    const keys = Object.keys(value);
    if (keys.length !== value.length || keys.some((key, i) => key !== String(i))) {
      throw new TypeError('Destination snapshot contains a sparse or extended array');
    }
    result = value.map(item => canonicalValue(item, stack));
  } else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError('Destination snapshot contains a non-plain object');
    }
    result = Object.create(null);
    for (const key of Object.keys(value).sort()) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        throw new TypeError('Destination snapshot contains an accessor property');
      }
      result[key] = canonicalValue(descriptor.value, stack);
    }
  }
  stack.delete(value);
  return result;
}
function stableJson(value) {
  return JSON.stringify(canonicalValue(value));
}
function identity(row) {
  return JSON.stringify([row.accountId, row.recordType, row.recordId]);
}
function validateDestination(snapshot, expectedAccount) {
  if (!isObject(snapshot)) throw new TypeError('destinationSnapshot must be an object');
  onlyKeys(snapshot, ['accountPartition', 'snapshotVersion', 'capturedAt', 'complete', 'records', 'tombstones', 'pendingOperations'], 'Destination snapshot');
  if (requiredText(snapshot.accountPartition, 'destination.accountPartition') !== expectedAccount) {
    throw new TypeError('Destination account partition does not match the selected account');
  }
  const snapshotVersion = requiredText(snapshot.snapshotVersion, 'destination.snapshotVersion');
  if (snapshot.capturedAt !== undefined) validTimestamp(snapshot.capturedAt, 'destination.capturedAt');
  if (snapshot.complete !== true) throw new TypeError('Destination snapshot must be explicitly marked complete');
  for (const name of ['records', 'tombstones', 'pendingOperations']) {
    if (!Array.isArray(snapshot[name])) throw new TypeError('Destination ' + name + ' must be an array');
  }

  for (const [index, row] of snapshot.records.entries()) {
    if (!isObject(row)) throw new TypeError('Invalid destination record at index ' + index);
    onlyKeys(row, RECORD_KEYS, 'Destination record metadata');
    if (requiredText(row.accountId, 'destination.record.accountId') !== expectedAccount) throw new TypeError('Destination record account mismatch');
    if (!RECORD_TYPES.has(row.recordType)) throw new TypeError('Destination record has unsupported recordType');
    requiredText(row.recordId, 'destination.record.recordId');
    validRevision(row.revision, 'destination.record.revision');
    if (!isObject(row.record)) throw new TypeError('Destination record payload must be an object');
    if (row.record.id != null && row.record.id !== row.recordId) throw new TypeError('Destination record identity does not match recordId');
    validTimestamp(row.updatedAt, 'destination.record.updatedAt');
    stableJson(row.record);
  }
  const recordMap = new Map();
  for (const row of snapshot.records) {
    const key = identity(row);
    if (recordMap.has(key)) throw new TypeError('Destination contains duplicate record identities');
    recordMap.set(key, row);
  }

  for (const [index, row] of snapshot.tombstones.entries()) {
    if (!isObject(row)) throw new TypeError('Invalid destination tombstone at index ' + index);
    onlyKeys(row, TOMBSTONE_KEYS, 'Destination tombstone metadata');
    if (requiredText(row.accountId, 'destination.tombstone.accountId') !== expectedAccount) throw new TypeError('Destination tombstone account mismatch');
    if (!RECORD_TYPES.has(row.recordType)) throw new TypeError('Destination tombstone has unsupported recordType');
    requiredText(row.recordId, 'destination.tombstone.recordId');
    requiredText(row.operationId, 'destination.tombstone.operationId');
    validRevision(row.expectedRevision, 'destination.tombstone.expectedRevision');
    validTimestamp(row.createdAt, 'destination.tombstone.createdAt');
  }
  const tombstoneMap = new Map();
  const tombstoneOperationMap = new Map();
  for (const row of snapshot.tombstones) {
    const key = identity(row);
    if (tombstoneMap.has(key)) throw new TypeError('Destination contains duplicate tombstone identities');
    if (tombstoneOperationMap.has(row.operationId)) throw new TypeError('Destination contains duplicate tombstone operation IDs');
    tombstoneMap.set(key, row);
    tombstoneOperationMap.set(row.operationId, row);
  }
  for (const key of recordMap.keys()) {
    if (tombstoneMap.has(key)) throw new TypeError('Destination contains a visible record that is also tombstoned');
  }

  const operationMap = new Map();
  for (const [index, row] of snapshot.pendingOperations.entries()) {
    if (!isObject(row)) throw new TypeError('Invalid destination pending operation at index ' + index);
    if (['leaseToken', 'leaseUntil', '_leaseRecoveryReason'].some(key => Object.hasOwn(row, key))) {
      throw new TypeError('Destination must not contain reusable delivery lease data');
    }
    onlyKeys(row, OPERATION_KEYS, 'Destination pending operation metadata');
    if (requiredText(row.accountId, 'destination.operation.accountId') !== expectedAccount) throw new TypeError('Destination operation account mismatch');
    requiredText(row.operationId, 'destination.operation.operationId');
    if (!RECORD_TYPES.has(row.recordType)) throw new TypeError('Destination operation has unsupported recordType');
    requiredText(row.recordId, 'destination.operation.recordId');
    if (row.type !== 'delete' || row.payload !== null) throw new TypeError('Destination contains an unsupported pending operation');
    validRevision(row.expectedRevision, 'destination.operation.expectedRevision');
    if (!OPERATION_STATES.has(row.state)) throw new TypeError('Destination operation has unsupported state');
    if (!Number.isSafeInteger(row.attempts) || row.attempts < 0) throw new TypeError('Destination operation attempts are invalid');
    validTimestamp(row.createdAt, 'destination.operation.createdAt');
    const key = row.operationId;
    if (operationMap.has(key)) throw new TypeError('Destination contains duplicate pending operation IDs');
    operationMap.set(key, row);
    const tomb = tombstoneMap.get(identity(row));
    if (!tomb || tomb.operationId !== row.operationId || tomb.expectedRevision !== row.expectedRevision) {
      throw new TypeError('Destination pending delete is missing its exact tombstone');
    }
  }
  return { snapshotVersion, capturedAt: snapshot.capturedAt, recordMap, tombstoneMap, tombstoneOperationMap, operationMap };
}
function compareOperation(a, b) {
  return a.accountId === b.accountId && a.operationId === b.operationId &&
    a.recordType === b.recordType && a.recordId === b.recordId &&
    a.type === b.type && a.expectedRevision === b.expectedRevision &&
    stableJson(a.payload) === stableJson(b.payload);
}
function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
function sortClassifications(items) {
  return items.sort((a, b) =>
    compareText(a.status, b.status) ||
    compareText(a.recordType || '', b.recordType || '') ||
    compareText(a.recordId || '', b.recordId || '') ||
    compareText(a.operationId || '', b.operationId || '')
  );
}

function previewBackupConflicts(serializedBackup, expectedAccountInput, destinationSnapshot, options = {}) {
  try {
    const expectedAccount = requiredText(expectedAccountInput, 'expectedAccountId');
    const validation = validateBackup(serializedBackup, expectedAccount, options.backupOptions || {});
    if (!validation.valid) {
      return {
        valid: false, preview: null, errors: validation.errors,
        previewOnly: true, writesPerformed: false, networkRequestsPerformed: false,
        pendingOperationsDispatched: false, conflictsAutomaticallyResolved: 0
      };
    }
    const backup = JSON.parse(serializedBackup);
    const destination = validateDestination(destinationSnapshot, expectedAccount);
    const destinationRecords = destination.recordMap;
    const destinationTombstones = destination.tombstoneMap;
    const destinationOperations = destination.operationMap;
    const destinationTombstonesByOperation = destination.tombstoneOperationMap;
    const classifications = [];

    for (const row of backup.records) {
      const key = identity(row);
      const localTombstone = destinationTombstones.get(key);
      if (localTombstone) {
        classifications.push({ category: 'record', status: 'tombstone-protection', recordType: row.recordType, recordId: row.recordId });
        continue;
      }
      const local = destinationRecords.get(key);
      if (!local) {
        classifications.push({ category: 'record', status: 'new-record-candidate', recordType: row.recordType, recordId: row.recordId });
      } else if (local.revision === row.revision && stableJson(local.record) === stableJson(row.record)) {
        classifications.push({ category: 'record', status: 'already-present', recordType: row.recordType, recordId: row.recordId });
      } else {
        classifications.push({ category: 'record', status: 'record-conflict', recordType: row.recordType, recordId: row.recordId });
      }
    }

    for (const row of backup.tombstones) {
      const key = identity(row);
      const localTombstone = destinationTombstones.get(key);
      const tombstoneWithOperationId = destinationTombstonesByOperation.get(row.operationId);
      if (localTombstone) {
        const same = localTombstone.operationId === row.operationId &&
          localTombstone.expectedRevision === row.expectedRevision;
        classifications.push({
          category: 'tombstone', status: same ? 'already-present' : 'tombstone-conflict',
          recordType: row.recordType, recordId: row.recordId, operationId: row.operationId
        });
      } else if (tombstoneWithOperationId) {
        classifications.push({
          category: 'tombstone', status: 'tombstone-conflict',
          recordType: row.recordType, recordId: row.recordId, operationId: row.operationId
        });
      } else if (destinationRecords.has(key)) {
        classifications.push({ category: 'tombstone', status: 'delete-review-required', recordType: row.recordType, recordId: row.recordId, operationId: row.operationId });
      } else {
        classifications.push({ category: 'tombstone', status: 'new-tombstone-candidate', recordType: row.recordType, recordId: row.recordId, operationId: row.operationId });
      }
    }

    for (const row of backup.pendingOperations) {
      const local = destinationOperations.get(row.operationId);
      if (local) {
        classifications.push({
          category: 'operation',
          status: compareOperation(local, row) ? 'already-present' : 'operation-conflict',
          recordType: row.recordType, recordId: row.recordId, operationId: row.operationId
        });
      } else {
        const tombstoneByOperation = destinationTombstonesByOperation.get(row.operationId);
        const tombstoneByRecord = destinationTombstones.get(identity(row));
        const tombstoneConflict = (tombstoneByOperation &&
          (identity(tombstoneByOperation) !== identity(row) ||
           tombstoneByOperation.expectedRevision !== row.expectedRevision)) ||
          (tombstoneByRecord &&
          (tombstoneByRecord.operationId !== row.operationId ||
           tombstoneByRecord.expectedRevision !== row.expectedRevision));
        classifications.push({
          category: 'operation',
          status: tombstoneConflict ? 'operation-conflict' : 'pending-operation-candidate',
          recordType: row.recordType, recordId: row.recordId, operationId: row.operationId
        });
      }
    }

    sortClassifications(classifications);
    const counts = {};
    for (const item of classifications) counts[item.status] = (counts[item.status] || 0) + 1;
    return {
      valid: true,
      preview: {
        reportVersion: 1,
        accountPartition: expectedAccount,
        backupFormatVersion: FORMAT_VERSION,
        destinationSnapshotVersion: destination.snapshotVersion,
        ...(destination.capturedAt ? { destinationSnapshotCapturedAt: destination.capturedAt } : {}),
        counts,
        classifications
      },
      errors: [],
      previewOnly: true,
      writesPerformed: false,
      networkRequestsPerformed: false,
      pendingOperationsDispatched: false,
      conflictsAutomaticallyResolved: 0
    };
  } catch (error) {
    return {
      valid: false, preview: null,
      errors: [error && error.message ? error.message : 'Backup conflict preview failed'],
      previewOnly: true, writesPerformed: false, networkRequestsPerformed: false,
      pendingOperationsDispatched: false, conflictsAutomaticallyResolved: 0
    };
  }
}

module.exports = { previewBackupConflicts };
