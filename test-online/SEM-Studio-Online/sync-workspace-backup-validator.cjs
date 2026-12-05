'use strict';

// Pure, preview-only validator for the isolated SEM workspace backup format.
// Accepts serialized JSON only. It never opens IndexedDB or performs writes.
const RECORD_TYPES = new Set([
  'sem_scripts', 'sem_content_plans', 'sem_media_assets', 'sem_approval_items'
]);
const FORMAT = 'sem-workspace-backup';
const FORMAT_VERSION = 1;
const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function requiredText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(field + ' must be a non-empty string');
  if (value !== value.trim()) throw new TypeError(field + ' must not contain surrounding whitespace');
  return value;
}
function isValidTimestamp(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,9}))?(Z|[+-](?:0\\d|1\\d|2[0-3]):[0-5]\\d)$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const hour = Number(hourText), minute = Number(minuteText), second = Number(secondText);
  if (year < 1 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= days[month - 1] && Number.isFinite(Date.parse(value));
}
function validDate(value, field) {
  if (!isValidTimestamp(value)) {
    throw new TypeError(field + ' must be a valid date string');
  }
}
function validRevision(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(field + ' must be a non-negative safe integer');
  }
}
// Count UTF-8 bytes without allocating a second buffer proportional to the input.
// Stop as soon as the configured ceiling is exceeded.
function utf8ByteLengthAtMost(value, ceiling) {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length &&
             value.charCodeAt(i + 1) >= 0xdc00 && value.charCodeAt(i + 1) <= 0xdfff) {
      bytes += 4;
      i += 1;
    } else bytes += 3; // Includes lone surrogates, matching TextEncoder replacement behavior.
    if (bytes > ceiling) return ceiling + 1;
  }
  return bytes;
}

function onlyKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new TypeError(label + ' contains unsupported field: ' + key);
  }
}
function uniqueBy(items, keyOf, label) {
  const seen = new Set();
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) throw new TypeError('Backup contains duplicate ' + label);
    seen.add(key);
  }
}
function validateBackup(serializedInput, expectedAccountInput, options = {}) {
  const errors = [];
  try {
    const expectedAccount = requiredText(expectedAccountInput, 'expectedAccountId');
    if (typeof serializedInput !== 'string') throw new TypeError('backup input must be serialized JSON text');
    const maxBytes = options.maxBytes === undefined ? DEFAULT_MAX_BYTES : options.maxBytes;
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError('maxBytes must be a positive safe integer');
    const byteLength = utf8ByteLengthAtMost(serializedInput, maxBytes);
    if (byteLength > maxBytes) throw new TypeError('Backup exceeds the configured size limit');
    let backup;
    try { backup = JSON.parse(serializedInput); }
    catch (_) { throw new TypeError('Backup is not valid JSON'); }
    if (!isObject(backup)) throw new TypeError('Backup envelope must be an object');
    onlyKeys(backup, ['format', 'formatVersion', 'createdAt', 'productVersion', 'accountPartition', 'records', 'tombstones', 'pendingOperations', 'manifest', 'integrity'], 'Backup envelope');
    if (backup.format !== FORMAT) throw new TypeError('Unsupported backup format');
    if (backup.formatVersion !== FORMAT_VERSION) throw new TypeError('Unsupported backup format version');
    const accountPartition = requiredText(backup.accountPartition, 'accountPartition');
    if (accountPartition !== expectedAccount) throw new TypeError('Backup account partition does not match the selected account');
    validDate(backup.createdAt, 'createdAt');
    requiredText(backup.productVersion, 'productVersion');
    if (!Array.isArray(backup.records) || !Array.isArray(backup.tombstones) ||
        !Array.isArray(backup.pendingOperations)) {
      throw new TypeError('Backup records, tombstones, and pendingOperations must be arrays');
    }
    if (!isObject(backup.manifest)) throw new TypeError('Backup manifest must be an object');
    onlyKeys(backup.manifest, ['recordCount', 'tombstoneCount', 'pendingOperationCount', 'hasPendingOperations'], 'Backup manifest');
    if (!isObject(backup.integrity) || backup.integrity.algorithm !== 'none' ||
        backup.integrity.readBackValidated !== true) {
      throw new TypeError('Backup integrity metadata is unsupported or not read-back validated');
    }
    onlyKeys(backup.integrity, ['algorithm', 'readBackValidated', 'note'], 'Backup integrity metadata');

    for (const [index, row] of backup.records.entries()) {
      if (!isObject(row)) throw new TypeError('Invalid workspace record at index ' + index);
      onlyKeys(row, ['accountId', 'recordType', 'recordId', 'revision', 'record', 'updatedAt'], 'Workspace record metadata');
      if (requiredText(row.accountId, 'record.accountId') !== accountPartition) throw new TypeError('Workspace record account partition mismatch');
      if (!RECORD_TYPES.has(row.recordType)) throw new TypeError('Workspace record has unsupported recordType');
      const recordId = requiredText(row.recordId, 'record.recordId');
      validRevision(row.revision, 'record.revision');
      if (!isObject(row.record)) throw new TypeError('Workspace record payload must be an object');
      if (row.record.id != null && row.record.id !== recordId) throw new TypeError('Workspace record identity does not match recordId');
      validDate(row.updatedAt, 'record.updatedAt');
    }
    uniqueBy(backup.records, row => JSON.stringify([row.accountId, row.recordType, row.recordId]), 'workspace record identity');

    for (const [index, tombstone] of backup.tombstones.entries()) {
      if (!isObject(tombstone)) throw new TypeError('Invalid tombstone at index ' + index);
      onlyKeys(tombstone, ['accountId', 'recordType', 'recordId', 'operationId', 'expectedRevision', 'createdAt'], 'Tombstone metadata');
      if (requiredText(tombstone.accountId, 'tombstone.accountId') !== accountPartition) throw new TypeError('Tombstone account partition mismatch');
      if (!RECORD_TYPES.has(tombstone.recordType)) throw new TypeError('Tombstone has unsupported recordType');
      requiredText(tombstone.recordId, 'tombstone.recordId');
      requiredText(tombstone.operationId, 'tombstone.operationId');
      validRevision(tombstone.expectedRevision, 'tombstone.expectedRevision');
      validDate(tombstone.createdAt, 'tombstone.createdAt');
    }
    uniqueBy(backup.tombstones, row => JSON.stringify([row.accountId, row.recordType, row.recordId]), 'tombstone identity');
    uniqueBy(backup.tombstones, row => row.operationId, 'tombstone operationId');
    const tombstoneIdentities = new Set(backup.tombstones.map(row => JSON.stringify([row.accountId, row.recordType, row.recordId])));
    if (backup.records.some(row => tombstoneIdentities.has(JSON.stringify([row.accountId, row.recordType, row.recordId])))) {
      throw new TypeError('Backup contains a visible record that is also tombstoned');
    }

    for (const [index, operation] of backup.pendingOperations.entries()) {
      if (!isObject(operation)) throw new TypeError('Invalid pending operation at index ' + index);
      // Give lease metadata an explicit security error before the general
      // metadata allowlist rejects the same unknown keys.
      if (['leaseToken', 'leaseUntil', '_leaseRecoveryReason'].some(key => Object.hasOwn(operation, key))) {
        throw new TypeError('Backup must not contain reusable delivery lease data');
      }
      onlyKeys(operation, ['accountId', 'operationId', 'recordType', 'recordId', 'type', 'expectedRevision', 'payload', 'state', 'attempts', 'createdAt'], 'Pending operation metadata');
      if (requiredText(operation.accountId, 'operation.accountId') !== accountPartition) throw new TypeError('Pending operation account partition mismatch');
      if (!RECORD_TYPES.has(operation.recordType)) throw new TypeError('Pending operation has unsupported recordType');
      requiredText(operation.operationId, 'operation.operationId');
      requiredText(operation.recordId, 'operation.recordId');
      if (operation.type !== 'delete' || operation.payload !== null) throw new TypeError('Only pending delete operations are supported by this backup version');
      validRevision(operation.expectedRevision, 'operation.expectedRevision');
      if (operation.state !== 'pending') throw new TypeError('Exported pending operations must use the pending state');
      if (!Number.isSafeInteger(operation.attempts) || operation.attempts < 0) throw new TypeError('Pending operation attempts must be a non-negative safe integer');
      validDate(operation.createdAt, 'operation.createdAt');
    }
    uniqueBy(backup.pendingOperations, row => row.operationId, 'pending operationId');

    for (const operation of backup.pendingOperations) {
      const match = backup.tombstones.some(tombstone =>
        tombstone.accountId === operation.accountId &&
        tombstone.recordType === operation.recordType &&
        tombstone.recordId === operation.recordId &&
        tombstone.operationId === operation.operationId &&
        tombstone.expectedRevision === operation.expectedRevision
      );
      if (!match) throw new TypeError('Pending delete is missing its matching tombstone');
    }

    const expectedManifest = {
      recordCount: backup.records.length,
      tombstoneCount: backup.tombstones.length,
      pendingOperationCount: backup.pendingOperations.length,
      hasPendingOperations: backup.pendingOperations.length > 0
    };
    for (const [key, value] of Object.entries(expectedManifest)) {
      if (backup.manifest[key] !== value) throw new TypeError('Backup manifest does not match ' + key);
    }

    return {
      valid: true,
      preview: {
        formatVersion: FORMAT_VERSION,
        accountPartition,
        createdAt: backup.createdAt,
        productVersion: backup.productVersion,
        recordCount: backup.records.length,
        tombstoneCount: backup.tombstones.length,
        pendingOperationCount: backup.pendingOperations.length,
        hasPendingOperations: backup.pendingOperations.length > 0,
        integrity: 'structural-readback-only',
        importMode: 'preview-only',
        writesPerformed: false,
        warning: 'This validates structure only. It does not authenticate the file, prove integrity, authorize the account, or restore data.'
      },
      errors
    };
  } catch (error) {
    errors.push(error && error.message ? error.message : 'Backup validation failed');
    return { valid: false, preview: null, errors, writesPerformed: false };
  }
}

module.exports = { validateBackup, DEFAULT_MAX_BYTES, FORMAT, FORMAT_VERSION };
