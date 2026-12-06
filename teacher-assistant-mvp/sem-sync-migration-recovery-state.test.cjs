'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createMigrationState,
  advanceMigrationState,
  resumeMigrationState
} = require('../test-online/SEM-Studio-Online/sync-migration-recovery-state.cjs');

const accountId = 'account-A';
const migrationId = 'migration-001';
const event = (type, extra = {}) => ({ type, accountId, ...extra });

function toCaptured() {
  return advanceMigrationState(
    createMigrationState({ accountId, migrationId }),
    event('CAPTURE_VERIFIED', { captureId: 'capture-1', stable: true, readOnly: true })
  );
}
function toArchived() {
  return advanceMigrationState(
    toCaptured(),
    event('ARCHIVE_VERIFIED', {
      captureId: 'capture-1',
      archiveKey: 'semStudioV1:legacyArchive:account-A',
      byteExact: true,
      sourcePreserved: true
    })
  );
}
function toPrepared() {
  return advanceMigrationState(
    toArchived(),
    event('WORKSPACE_PREPARED', { workspaceKey: 'semStudioV1:account:account-A' })
  );
}
function toVerified() {
  return advanceMigrationState(
    toPrepared(),
    event('WORKSPACE_VERIFIED', {
      workspaceKey: 'semStudioV1:account:account-A',
      workspaceAccountId: accountId,
      verified: true
    })
  );
}

test('requires stable read-only capture before any later stage', () => {
  const initial = createMigrationState({ accountId, migrationId });
  assert.throws(() => advanceMigrationState(initial, event('ARCHIVE_VERIFIED', {
    captureId: 'capture-1',
    archiveKey: 'archive',
    byteExact: true,
    sourcePreserved: true
  })), /out of sequence|does not match|does not verify/);
  assert.throws(() => advanceMigrationState(initial, event('CAPTURE_VERIFIED', {
    captureId: 'capture-1', stable: false, readOnly: true
  })), /not verified/);
  assert.equal(initial.stage, 'not_started');
});

test('enforces capture -> archive -> workspace preparation -> verification -> marker order', () => {
  const captured = toCaptured();
  const archived = toArchived();
  const prepared = toPrepared();
  const verified = toVerified();
  const completed = advanceMigrationState(verified, event('COMPLETION_MARKED', {
    markerVersion: '1',
    markerWritten: true
  }));
  assert.deepEqual(
    [captured.stage, archived.stage, prepared.stage, verified.stage, completed.stage],
    ['captured', 'archived', 'workspace_prepared', 'workspace_verified', 'completed']
  );
  assert.equal(completed.markerVersion, '1');
});

test('never permits a completion marker before verified account workspace', () => {
  for (const state of [createMigrationState({ accountId, migrationId }), toCaptured(), toArchived(), toPrepared()]) {
    assert.throws(() => advanceMigrationState(state, event('COMPLETION_MARKED', {
      markerVersion: '1', markerWritten: true
    })));
  }
});

test('archive must match the captured snapshot and preserve source bytes', () => {
  const captured = toCaptured();
  assert.throws(() => advanceMigrationState(captured, event('ARCHIVE_VERIFIED', {
    captureId: 'different-capture',
    archiveKey: 'archive',
    byteExact: true,
    sourcePreserved: true
  })));
  assert.throws(() => advanceMigrationState(captured, event('ARCHIVE_VERIFIED', {
    captureId: 'capture-1',
    archiveKey: 'archive',
    byteExact: false,
    sourcePreserved: true
  })));
});

test('workspace verification must match both account and prepared workspace key', () => {
  const prepared = toPrepared();
  assert.throws(() => advanceMigrationState(prepared, event('WORKSPACE_VERIFIED', {
    workspaceKey: 'other-workspace',
    workspaceAccountId: accountId,
    verified: true
  })));
  assert.throws(() => advanceMigrationState(prepared, event('WORKSPACE_VERIFIED', {
    workspaceKey: 'semStudioV1:account:account-A',
    workspaceAccountId: 'account-B',
    verified: true
  })));
});

test('account switching cannot adopt or mutate an existing migration', () => {
  const captured = toCaptured();
  assert.throws(() => advanceMigrationState(captured, {
    type: 'ARCHIVE_VERIFIED',
    accountId: 'account-B',
    captureId: 'capture-1',
    archiveKey: 'archive',
    byteExact: true,
    sourcePreserved: true
  }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.throws(() => resumeMigrationState(captured, 'account-B'),
    error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(captured.stage, 'captured');
});

test('restart resumes the same validated state and retries only the incomplete stage', () => {
  const archived = toArchived();
  const resumed = resumeMigrationState(JSON.parse(JSON.stringify(archived)), accountId);
  assert.deepEqual(resumed, archived);
  assert.equal(advanceMigrationState(resumed, event('WORKSPACE_PREPARED', {
    workspaceKey: 'semStudioV1:account:account-A'
  })).stage, 'workspace_prepared');
});

test('interruption and quota failures retain the last verified stage for retry', () => {
  const archived = toArchived();
  const failed = advanceMigrationState(archived, event('STEP_FAILED', { code: 'quota_exceeded' }));
  assert.equal(failed.stage, 'archived');
  assert.deepEqual(failed.lastFailure, { code: 'quota_exceeded', atStage: 'archived' });
  const retry = advanceMigrationState(failed, event('RETRY'));
  assert.equal(retry.stage, 'archived');
  assert.equal(retry.lastFailure, null);
});

test('repeated verified events are idempotent and cannot change established identities', () => {
  const captured = toCaptured();
  assert.deepEqual(advanceMigrationState(captured, event('CAPTURE_VERIFIED', {
    captureId: 'capture-1', stable: true, readOnly: true
  })), captured);
  const archived = toArchived();
  assert.deepEqual(advanceMigrationState(archived, event('ARCHIVE_VERIFIED', {
    captureId: 'capture-1',
    archiveKey: 'semStudioV1:legacyArchive:account-A',
    byteExact: true,
    sourcePreserved: true
  })), archived);
  assert.throws(() => advanceMigrationState(archived, event('ARCHIVE_VERIFIED', {
    captureId: 'capture-1', archiveKey: 'different-archive',
    byteExact: true, sourcePreserved: true
  })));
});

test('invalid persisted state and unrecognized failure codes fail closed', () => {
  assert.throws(() => resumeMigrationState({ version: 1, accountId, migrationId, stage: 'completed' }, accountId));
  assert.throws(() => advanceMigrationState(toCaptured(), event('STEP_FAILED', { code: 'delete_source' })));
});

test('states are immutable and original input is not mutated', () => {
  const initial = createMigrationState({ accountId, migrationId });
  const captured = toCaptured();
  assert.equal(initial.stage, 'not_started');
  assert.equal(Object.isFrozen(initial), true);
  assert.equal(Object.isFrozen(captured), true);
});


test('persisted identity fields enforce the same 256-character limit as events', () => {
  const completed = advanceMigrationState(toVerified(), event('COMPLETION_MARKED', {
    markerVersion: '1',
    markerWritten: true
  }));
  const cases = [
    [createMigrationState({ accountId, migrationId }), 'accountId'],
    [createMigrationState({ accountId, migrationId }), 'migrationId'],
    [toCaptured(), 'captureId'],
    [toArchived(), 'archiveKey'],
    [toPrepared(), 'workspaceKey'],
    [completed, 'markerVersion']
  ];
  for (const [validState, field] of cases) {
    const malformed = { ...validState, [field]: 'x'.repeat(257) };
    assert.throws(() => resumeMigrationState(malformed, accountId), /Invalid persisted/);
  }
});

test('validated failure metadata is copied and deeply frozen', () => {
  const failed = advanceMigrationState(toArchived(), event('STEP_FAILED', {
    code: 'quota_exceeded'
  }));
  assert.equal(Object.isFrozen(failed), true);
  assert.equal(Object.isFrozen(failed.lastFailure), true);
  assert.throws(() => { failed.lastFailure.code = 'interrupted'; }, TypeError);

  const persisted = JSON.parse(JSON.stringify(failed));
  const resumed = resumeMigrationState(persisted, accountId);
  assert.notEqual(resumed.lastFailure, persisted.lastFailure);
  assert.equal(Object.isFrozen(resumed.lastFailure), true);
});


test('persisted identities cannot appear before their verified migration stage', () => {
  const initial = createMigrationState({ accountId, migrationId });
  const captured = toCaptured();
  const archived = toArchived();
  const prepared = toPrepared();
  const verified = toVerified();
  const completed = advanceMigrationState(verified, event('COMPLETION_MARKED', {
    markerVersion: 'marker-v1', markerWritten: true
  }));
  const invalidStates = [
    { ...initial, captureId: 'premature-capture' },
    { ...initial, archiveKey: 'premature-archive' },
    { ...captured, archiveKey: 'premature-archive' },
    { ...captured, workspaceKey: 'premature-workspace' },
    { ...archived, workspaceKey: 'premature-workspace' },
    { ...prepared, markerVersion: 'premature-marker' },
    { ...verified, markerVersion: 'premature-marker' },
    { ...completed, markerVersion: null }
  ];
  for (const invalid of invalidStates) {
    assert.throws(() => resumeMigrationState(invalid, accountId));
  }
});

test('persisted state rejects unknown fields and failure stage mismatches', () => {
  const captured = toCaptured();
  assert.throws(() => resumeMigrationState({
    ...captured, unrecognizedAuthority: true
  }, accountId));
  const failed = advanceMigrationState(captured, event('STEP_FAILED', {
    code: 'interrupted'
  }));
  const forgedFailure = {
    ...failed,
    lastFailure: { code: 'interrupted', atStage: 'completed' }
  };
  assert.throws(() => resumeMigrationState(forgedFailure, accountId));
});

test('idempotent replays must still carry valid verification evidence', () => {
  const captured = toCaptured();
  assert.throws(() => advanceMigrationState(captured, event('CAPTURE_VERIFIED', {
    captureId: 'capture-1', stable: false, readOnly: true
  })), /not verified/);

  const archived = toArchived();
  assert.throws(() => advanceMigrationState(archived, event('ARCHIVE_VERIFIED', {
    captureId: 'capture-1',
    archiveKey: 'semStudioV1:legacyArchive:account-A',
    byteExact: false,
    sourcePreserved: true
  })), /does not verify/);

  const verified = toVerified();
  assert.throws(() => advanceMigrationState(verified, event('WORKSPACE_VERIFIED', {
    workspaceKey: 'semStudioV1:account:account-A',
    workspaceAccountId: accountId,
    verified: false
  })), /not valid/);

  const completed = advanceMigrationState(verified, event('COMPLETION_MARKED', {
    markerVersion: '1', markerWritten: true
  }));
  assert.throws(() => advanceMigrationState(completed, event('COMPLETION_MARKED', {
    markerVersion: '1', markerWritten: false
  })), /forbidden/);
});
