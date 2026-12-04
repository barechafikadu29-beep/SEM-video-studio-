'use strict';

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ':' + stableStringify(value[key])
  ).join(',') + '}';
}

function sameRecord(left, right) {
  return stableStringify(left) === stableStringify(right);
}

function changedFields(base, next) {
  const before = base && typeof base === 'object' ? base : {};
  const after = next && typeof next === 'object' ? next : {};
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(key => !sameRecord(before[key], after[key]))
    .sort();
}

function validRevision(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

/**
 * Compare a local edit with the last acknowledged base and the current server
 * version. This is a pure decision function: it performs no writes and never
 * auto-merges concurrent edits.
 *
 * Revisions must be server-authoritative and monotonic. A caller must persist
 * the base snapshot and baseRevision when a record is acknowledged.
 */
function assessSyncChange(input) {
  if (!input || typeof input !== 'object') {
    return { status: 'invalid-input', reason: 'A sync comparison object is required.' };
  }

  const {
    base = null,
    local = null,
    remote = null,
    baseRevision,
    remoteRevision,
    localDeleted = false,
    remoteDeleted = false
  } = input;

  if (!validRevision(baseRevision) || !validRevision(remoteRevision)) {
    return { status: 'invalid-revision', reason: 'Revisions must be non-negative safe integers.' };
  }

  if (remoteRevision < baseRevision) {
    return {
      status: 'stale-remote',
      baseRevision,
      remoteRevision,
      reason: 'The server response is older than the last acknowledged base.'
    };
  }

  if (localDeleted && remoteDeleted) {
    return { status: 'already-deleted', revision: remoteRevision };
  }

  const localChanged = localDeleted || !sameRecord(base, local);
  const remoteChanged = remoteDeleted || !sameRecord(base, remote);

  if (remoteRevision === baseRevision && remoteChanged) {
    return {
      status: 'revision-contract-violation',
      baseRevision,
      remoteRevision,
      base,
      local,
      remote,
      localDeleted,
      remoteDeleted,
      reason: 'Remote content changed without advancing the server revision.'
    };
  }

  if (!localChanged) {
    return remoteDeleted
      ? { status: 'accept-remote-delete', revision: remoteRevision }
      : { status: 'accept-remote', record: remote, revision: remoteRevision };
  }

  if (!remoteChanged) {
    return localDeleted
      ? { status: 'ready-to-delete', expectedRevision: remoteRevision }
      : {
          status: 'ready-to-save',
          record: local,
          expectedRevision: remoteRevision,
          changedFields: changedFields(base, local)
        };
  }

  return {
    status: 'conflict',
    base,
    local,
    remote,
    baseRevision,
    remoteRevision,
    localDeleted,
    remoteDeleted,
    localChangedFields: localDeleted ? ['<deleted>'] : changedFields(base, local),
    remoteChangedFields: remoteDeleted ? ['<deleted>'] : changedFields(base, remote)
  };
}

module.exports = { assessSyncChange, changedFields, sameRecord };
