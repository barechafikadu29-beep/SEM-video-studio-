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
  if (!isObject(state) || state.version !== 1 || !STAGES.includes(state.stage)) {
    throw new TypeError('Invalid migration recovery state');
  }
  const stateFields = [
    'version', 'accountId', 'migrationId', 'stage',
    'captureId', 'archiveKey', 'workspaceKey', 'markerVersion', 'lastFailure'
  ];
  const actualFields = Object.keys(state).sort();
  if (actualFields.length !== stateFields.length ||
      actualFields.some((field, index) => field !== stateFields.slice().sort()[index])) {
    throw new TypeError('Invalid migration recovery state fields');
  }
  requireText(state.accountId, 'persisted accountId');
  requireText(state.migrationId, 'persisted migrationId');
  const nullableText = ['captureId', 'archiveKey', 'workspaceKey', 'markerVersion'];
  for (const field of nullableText) {
    if (state[field] !== null) requireText(state[field], 'persisted ' + field);
  }
  if (state.lastFailure !== null &&
      (!isObject(state.lastFailure) ||
       Object.keys(state.lastFailure).length !== 2 ||
       !FAILURE_CODES.has(state.lastFailure.code) ||
       typeof state.lastFailure.atStage !== 'string' ||
       state.lastFailure.atStage !== state.stage)) {
    throw new TypeError('Invalid migration recovery state');
  }
  const index = STAGES.indexOf(state.stage);
  if (index >= 1 && !state.captureId) throw new TypeError('Captured state requires captureId');
  if (index >= 2 && !state.archiveKey) throw new TypeError('Archived state requires archiveKey');
  if (index >= 3 && !state.workspaceKey) throw new TypeError('Prepared state requires workspaceKey');
  if (index < 1 && state.captureId !== null) throw new TypeError('Unstarted state cannot contain captureId');
  if (index < 2 && state.archiveKey !== null) throw new TypeError('Unarchived state cannot contain archiveKey');
  if (index < 3 && state.workspaceKey !== null) throw new TypeError('Unprepared state cannot contain workspaceKey');
  if (state.stage === 'completed' && !state.markerVersion) {
    throw new TypeError('Completed state requires markerVersion');
  }
  if (state.stage !== 'completed' && state.markerVersion !== null) {
    throw new TypeError('Incomplete state cannot contain markerVersion');
  }
  const normalized = { ...state };
  if (state.lastFailure !== null) {
    normalized.lastFailure = Object.freeze({
      code: state.lastFailure.code,
      atStage: state.lastFailure.atStage
    });
  }
  return freezeState(normalized);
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
      if (event.stable !== true || event.readOnly !== true) {
        throw new Error('Capture evidence is not verified');
      }
      if (state.stage === 'captured' && state.captureId === captureId) return state;
      if (state.stage !== 'not_started') throw new Error('Capture is out of sequence');
      return freezeState({ ...state, stage: 'captured', captureId, lastFailure: null });
    }
    case 'ARCHIVE_VERIFIED': {
      const archiveKey = requireText(event.archiveKey, 'archiveKey');
      if (event.captureId !== state.captureId ||
          event.byteExact !== true || event.sourcePreserved !== true) {
        throw new Error('Archive evidence does not verify the captured snapshot');
      }
      if (state.stage === 'archived' && state.archiveKey === archiveKey) return state;
      if (state.stage !== 'captured') {
        throw new Error('Archive does not match the captured snapshot');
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
      if (event.workspaceKey !== state.workspaceKey ||
          event.workspaceAccountId !== state.accountId ||
          event.verified !== true) {
        throw new Error('Workspace verification evidence is not valid for this account');
      }
      if (state.stage === 'workspace_verified') return state;
      if (state.stage !== 'workspace_prepared') {
        throw new Error('Workspace verification evidence is not valid for this account');
      }
      return freezeState({ ...state, stage: 'workspace_verified', lastFailure: null });
    }
    case 'COMPLETION_MARKED': {
      const markerVersion = requireText(event.markerVersion, 'markerVersion');
      if (event.markerWritten !== true) {
        throw new Error('Completion marker is forbidden before workspace verification');
      }
      if (state.stage === 'completed' && state.markerVersion === markerVersion) return state;
      if (state.stage !== 'workspace_verified') {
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
