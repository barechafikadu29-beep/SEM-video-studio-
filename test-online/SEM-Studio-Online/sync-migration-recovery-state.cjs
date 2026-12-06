'use strict';

// Pure migration recovery state machine.
// It coordinates evidence supplied by separately reviewed adapters; it does
// not read/write browser storage, IndexedDB, network, auth, or application state.
// In particular, it never deletes legacy data or performs migration side effects.

const STAGES = Object.freeze([
  'not_started',
  'captured',
  'archived',
  'workspace_prepared',
  'workspace_verified',
  'completed'
]);
const FAILURE_CODES = new Set([
  'capture_unstable',
  'archive_conflict',
  'archive_write_failed',
  'archive_verification_failed',
  'workspace_write_failed',
  'workspace_verification_failed',
  'storage_unavailable',
  'quota_exceeded',
  'interrupted',
  'concurrent_change',
  'unknown_safe_failure'
]);

function isObject(value) {
  return value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    throw new TypeError('Invalid ' + field);
  }
  return value;
}

function assertAccount(state, event) {
  if (requireText(event.accountId, 'event accountId') !== state.accountId) {
    const error = new Error('Migration account mismatch; state was not changed');
    error.code = 'ACCOUNT_MISMATCH';
    throw error;
  }
}

function freezeState(state) {
  return Object.freeze({ ...state });
}

function createMigrationState({ accountId, migrationId }) {
  return freezeState({
    version: 1,
    accountId: requireText(accountId, 'accountId'),
    migrationId: requireText(migrationId, 'migrationId'),
    stage: 'not_started',
    captureId: null,
    archiveKey: null,
    workspaceKey: null,
    markerVersion: null,
    lastFailure: null
  });
}

function validateMigrationState(state) {
  if (!isObject(state) || state.version !== 1 ||
      typeof state.accountId !== 'string' || !state.accountId ||
      typeof state.migrationId !== 'string' || !state.migrationId ||
      !STAGES.includes(state.stage)) {
    throw new TypeError('Invalid migration recovery state');
  }
  const nullableText = ['captureId', 'archiveKey', 'workspaceKey', 'markerVersion'];
  for (const field of nullableText) {
    if (state[field] !== null && (typeof state[field] !== 'string' || !state[field])) {
      throw new TypeError('Invalid migration recovery state');
    }
  }
  if (state.lastFailure !== null &&
      (!isObject(state.lastFailure) || !FAILURE_CODES.has(state.lastFailure.code) ||
       typeof state.lastFailure.atStage !== 'string' ||
       !STAGES.includes(state.lastFailure.atStage))) {
    throw new TypeError('Invalid migration recovery state');
  }
  const index = STAGES.indexOf(state.stage);
  if (index >= 1 && !state.captureId) throw new TypeError('Captured state requires captureId');
  if (index >= 2 && !state.archiveKey) throw new TypeError('Archived state requires archiveKey');
  if (index >= 3 && !state.workspaceKey) throw new TypeError('Prepared state requires workspaceKey');
  if (index >= 4 && !state.markerVersion && state.stage === 'completed') {
    throw new TypeError('Completed state requires markerVersion');
  }
  return freezeState(state);
}

function advanceMigrationState(current, event) {
  const state = validateMigrationState(current);
  if (!isObject(event) || typeof event.type !== 'string') {
    throw new TypeError('Invalid migration event');
  }
  assertAccount(state, event);

  if (event.type === 'STEP_FAILED') {
    if (!FAILURE_CODES.has(event.code)) throw new TypeError('Invalid failure code');
    return freezeState({
      ...state,
      lastFailure: Object.freeze({ code: event.code, atStage: state.stage })
    });
  }
  if (event.type === 'RETRY') {
    return state.lastFailure === null ? state : freezeState({ ...state, lastFailure: null });
  }

  switch (event.type) {
    case 'CAPTURE_VERIFIED': {
      const captureId = requireText(event.captureId, 'captureId');
      if (state.stage === 'captured' && state.captureId === captureId) return state;
      if (state.stage !== 'not_started') throw new Error('Capture is out of sequence');
      if (event.stable !== true || event.readOnly !== true) {
        throw new Error('Capture evidence is not verified');
      }
      return freezeState({ ...state, stage: 'captured', captureId, lastFailure: null });
    }
    case 'ARCHIVE_VERIFIED': {
      const archiveKey = requireText(event.archiveKey, 'archiveKey');
      if (state.stage === 'archived' && state.archiveKey === archiveKey) return state;
      if (state.stage !== 'captured' || event.captureId !== state.captureId) {
        throw new Error('Archive does not match the captured snapshot');
      }
      if (event.byteExact !== true || event.sourcePreserved !== true) {
        throw new Error('Archive evidence is not verified');
      }
      return freezeState({ ...state, stage: 'archived', archiveKey, lastFailure: null });
    }
    case 'WORKSPACE_PREPARED': {
      const workspaceKey = requireText(event.workspaceKey, 'workspaceKey');
      if (state.stage === 'workspace_prepared' && state.workspaceKey === workspaceKey) return state;
      if (state.stage !== 'archived') throw new Error('Workspace preparation is out of sequence');
      return freezeState({ ...state, stage: 'workspace_prepared', workspaceKey, lastFailure: null });
    }
    case 'WORKSPACE_VERIFIED': {
      if (state.stage === 'workspace_verified') return state;
      if (state.stage !== 'workspace_prepared' ||
          event.workspaceKey !== state.workspaceKey ||
          event.workspaceAccountId !== state.accountId ||
          event.verified !== true) {
        throw new Error('Workspace verification evidence is not valid for this account');
      }
      return freezeState({ ...state, stage: 'workspace_verified', lastFailure: null });
    }
    case 'COMPLETION_MARKED': {
      const markerVersion = requireText(event.markerVersion, 'markerVersion');
      if (state.stage === 'completed' && state.markerVersion === markerVersion) return state;
      if (state.stage !== 'workspace_verified' || event.markerWritten !== true) {
        throw new Error('Completion marker is forbidden before workspace verification');
      }
      return freezeState({ ...state, stage: 'completed', markerVersion, lastFailure: null });
    }
    default:
      throw new TypeError('Unknown migration event');
  }
}

// Call on restart before resuming. A different active account must never adopt
// or continue this migration state.
function resumeMigrationState(persistedState, activeAccountId) {
  const state = validateMigrationState(persistedState);
  if (requireText(activeAccountId, 'activeAccountId') !== state.accountId) {
    const error = new Error('Active account differs from migration owner; resume refused');
    error.code = 'ACCOUNT_MISMATCH';
    throw error;
  }
  return state;
}

module.exports = {
  STAGES,
  createMigrationState,
  validateMigrationState,
  advanceMigrationState,
  resumeMigrationState
};
