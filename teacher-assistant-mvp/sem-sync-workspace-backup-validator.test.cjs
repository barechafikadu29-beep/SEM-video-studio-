'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateBackup, DEFAULT_MAX_BYTES } = require('../test-online/SEM-Studio-Online/sync-workspace-backup-validator.cjs');

function fixture() {
  return {
    format: 'sem-workspace-backup',
    formatVersion: 1,
    createdAt: '2026-12-05T00:00:00.000Z',
    productVersion: 'sem-test',
    accountPartition: 'teacher-A',
    records: [{
      accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'plan-1',
      revision: 3, record: { id: 'plan-1', title: 'A lesson plan' },
      updatedAt: '2026-12-05T00:00:00.000Z'
    }],
    tombstones: [{
      accountId: 'teacher-A', recordType: 'sem_content_plans', recordId: 'deleted-1',
      operationId: 'delete-1', expectedRevision: 4, createdAt: '2026-12-05T00:00:00.000Z'
    }],
    pendingOperations: [{
      accountId: 'teacher-A', operationId: 'delete-1', recordType: 'sem_content_plans',
      recordId: 'deleted-1', type: 'delete', expectedRevision: 4, payload: null,
      state: 'pending', attempts: 1, createdAt: '2026-12-05T00:00:00.000Z'
    }],
    manifest: { recordCount: 1, tombstoneCount: 1, pendingOperationCount: 1, hasPendingOperations: true },
    integrity: {
      algorithm: 'none', readBackValidated: true,
      note: 'No checksum, encryption, authenticity, or cloud-backup claim is provided.'
    }
  };
}
const validate = (value, account = 'teacher-A', options) =>
  validateBackup(JSON.stringify(value), account, options);

test('valid backup returns a preview summary and explicitly performs no writes', () => {
  const result = validate(fixture());
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual({
    records: result.preview.recordCount,
    tombstones: result.preview.tombstoneCount,
    pending: result.preview.pendingOperationCount,
    writes: result.preview.writesPerformed,
    mode: result.preview.importMode
  }, { records: 1, tombstones: 1, pending: 1, writes: false, mode: 'preview-only' });
});

test('rejects malformed JSON and non-string input', () => {
  assert.match(validateBackup('{not-json', 'teacher-A').errors[0], /valid JSON/);
  assert.match(validateBackup(fixture(), 'teacher-A').errors[0], /serialized JSON text/);
});

test('rejects unsupported format and future format versions', () => {
  const wrongFormat = fixture(); wrongFormat.format = 'other-format';
  assert.match(validate(wrongFormat).errors[0], /Unsupported backup format/);
  const future = fixture(); future.formatVersion = 2;
  assert.match(validate(future).errors[0], /Unsupported backup format version/);
});

test('rejects account-partition mismatch without attempting import', () => {
  const result = validate(fixture(), 'teacher-B');
  assert.equal(result.valid, false);
  assert.equal(result.preview, null);
  assert.equal(result.writesPerformed, false);
  assert.match(result.errors[0], /does not match the selected account/);
});

test('rejects duplicate record identities', () => {
  const backup = fixture();
  backup.records.push({ ...backup.records[0], record: { id: 'plan-1', title: 'duplicate' } });
  assert.match(validate(backup).errors[0], /duplicate workspace record identity/);
});

test('rejects mismatched record identity and invalid revisions', () => {
  const identity = fixture(); identity.records[0].record.id = 'other-id';
  assert.match(validate(identity).errors[0], /identity does not match/);
  const revision = fixture(); revision.records[0].revision = -1;
  assert.match(validate(revision).errors[0], /record.revision/);
});

test('rejects pending delete without an exact matching tombstone', () => {
  const backup = fixture(); backup.tombstones[0].expectedRevision = 3;
  assert.match(validate(backup).errors[0], /missing its matching tombstone/);
});

test('rejects duplicate pending operation IDs', () => {
  const backup = fixture();
  backup.pendingOperations.push({ ...backup.pendingOperations[0], recordId: 'deleted-2' });
  assert.match(validate(backup).errors[0], /duplicate pending operationId/);
});

test('rejects inconsistent manifest counts', () => {
  const backup = fixture(); backup.manifest.recordCount = 9;
  assert.match(validate(backup).errors[0], /manifest does not match recordCount/);
});

test('rejects lease data and unsupported operation state', () => {
  const lease = fixture(); lease.pendingOperations[0].leaseToken = 'secret';
  assert.match(validate(lease).errors[0], /reusable delivery lease data/);
  const state = fixture(); state.pendingOperations[0].state = 'in-flight';
  assert.match(validate(state).errors[0], /must use the pending state/);
});

test('rejects backup above configured byte limit', () => {
  const result = validateBackup(JSON.stringify(fixture()), 'teacher-A', { maxBytes: 10 });
  assert.match(result.errors[0], /configured size limit/);
  assert.equal(DEFAULT_MAX_BYTES, 25 * 1024 * 1024);
});

test('acknowledged tombstones without pending operations remain valid', () => {
  const backup = fixture();
  backup.pendingOperations = [];
  backup.manifest.pendingOperationCount = 0;
  backup.manifest.hasPendingOperations = false;
  assert.equal(validate(backup).valid, true);
});


test('rejects a visible record that is also tombstoned', () => {
  const backup = fixture();
  backup.records[0].recordId = 'deleted-1';
  backup.records[0].record.id = 'deleted-1';
  assert.match(validate(backup).errors[0], /visible record that is also tombstoned/);
});

test('rejects account partition values padded with whitespace', () => {
  const backup = fixture();
  backup.accountPartition = ' teacher-A ';
  assert.match(validate(backup).errors[0], /surrounding whitespace/);
});

test('rejects internal lease recovery metadata in exported operations', () => {
  const backup = fixture();
  backup.pendingOperations[0]._leaseRecoveryReason = 'expired';
  assert.match(validate(backup).errors[0], /reusable delivery lease data/);
});


test('enforces the byte ceiling using UTF-8 length for non-ASCII input', () => {
  const serialized = JSON.stringify(fixture()).replace('A lesson plan', 'A lesson 🚀');
  const bytes = Buffer.byteLength(serialized, 'utf8');
  assert.equal(validateBackup(serialized, 'teacher-A', { maxBytes: bytes }).valid, true);
  const tooSmall = validateBackup(serialized, 'teacher-A', { maxBytes: bytes - 1 });
  assert.equal(tooSmall.valid, false);
  assert.match(tooSmall.errors[0], /configured size limit/);
});


test('rejects permissive or impossible date strings in every backup timestamp', () => {
  const invalidCreatedAt = fixture();
  invalidCreatedAt.createdAt = '0'; // Date.parse accepts this non-timestamp shorthand.
  assert.match(validate(invalidCreatedAt).errors[0], /createdAt must be a valid date string/);

  const invalidRecordDate = fixture();
  invalidRecordDate.records[0].updatedAt = '2026-02-30T00:00:00.000Z';
  assert.match(validate(invalidRecordDate).errors[0], /record.updatedAt must be a valid date string/);

  const invalidOperationDate = fixture();
  invalidOperationDate.pendingOperations[0].createdAt = '2026-13-01T00:00:00.000Z';
  assert.match(validate(invalidOperationDate).errors[0], /operation.createdAt must be a valid date string/);

  const validOffset = fixture();
  validOffset.createdAt = '2026-12-05T03:00:00+03:00';
  assert.equal(validate(validOffset).valid, true);
});

test('rejects unexpected envelope and metadata fields rather than accepting hidden metadata', () => {
  const envelope = fixture(); envelope.accessToken = 'should-not-be-here';
  assert.match(validate(envelope).errors[0], /unsupported field: accessToken/);
  const record = fixture(); record.records[0].leaseToken = 'unexpected';
  assert.match(validate(record).errors[0], /Workspace record metadata contains unsupported field/);
  const operation = fixture(); operation.pendingOperations[0].debugSecret = 'unexpected';
  assert.match(validate(operation).errors[0], /Pending operation metadata contains unsupported field/);
  const integrity = fixture(); integrity.integrity.extra = true;
  assert.match(validate(integrity).errors[0], /Backup integrity metadata contains unsupported field/);
});
