'use strict';

// Pure three-way conflict classifier. Deliberately not wired to the live app.
// Only fields explicitly allowlisted by a future, reviewed domain policy may be
// combined automatically; timestamps are never used to decide which side wins.

function isPlainRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function normalizeJson(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('snapshots must contain finite JSON numbers');
    return value;
  }
  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype) throw new TypeError('snapshots must contain plain JSON arrays');
    if (seen.has(value)) throw new TypeError('cyclic snapshots are not supported');
    seen.add(value);
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some(key => typeof key === 'symbol')) throw new TypeError('symbol snapshot keys are not supported');
    for (const key of ownKeys) {
      if (key === 'length') continue;
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || String(index) !== key || index >= value.length) {
        throw new TypeError('arrays must not contain extra properties');
      }
    }
    const result = [];
    for (let index = 0; index < value.length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        throw new TypeError('arrays must be dense JSON arrays with data elements');
      }
      result.push(normalizeJson(descriptor.value, seen));
    }
    seen.delete(value);
    return result;
  }
  if (!isPlainRecord(value)) throw new TypeError('snapshots must contain plain JSON records');
  if (seen.has(value)) throw new TypeError('cyclic snapshots are not supported');
  seen.add(value);
  const result = {};
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.some(key => typeof key === 'symbol')) throw new TypeError('symbol snapshot keys are not supported');
  for (const key of ownKeys.sort()) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      throw new TypeError('snapshot fields must be enumerable data properties');
    }
    if (descriptor.value === undefined) throw new TypeError('undefined snapshot fields are not supported');
    Object.defineProperty(result, key, { value: normalizeJson(descriptor.value, seen), enumerable: true, configurable: true, writable: true });
  }
  seen.delete(value);
  return result;
}

function equal(a, b) {
  return JSON.stringify(normalizeJson(a)) === JSON.stringify(normalizeJson(b));
}

function owns(record, key) {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function fieldChanged(record, base, key) {
  const inRecord = owns(record, key);
  const inBase = owns(base, key);
  if (inRecord !== inBase) return true;
  return inRecord && !equal(record[key], base[key]);
}

function sameFieldValue(a, b, key) {
  const aHas = owns(a, key);
  const bHas = owns(b, key);
  return aHas === bHas && (!aHas || equal(a[key], b[key]));
}

function assignField(target, source, key) {
  if (owns(source, key)) Object.defineProperty(target, key, { value: normalizeJson(source[key]), enumerable: true, configurable: true, writable: true });
  else delete target[key];
}

/**
 * Compare a common base with local and remote snapshots.
 * mergeableFields is an explicit per-record-type allowlist supplied by a
 * reviewed domain policy. No merge is ever silently committed by this module.
 */
function analyzeThreeWayConflict({ base, local, remote, mergeableFields = [], identityFields = ['id', 'user_id', 'accountId', 'recordId', 'recordType'] }) {
  for (const [name, value] of [['base', base], ['local', local], ['remote', remote]]) {
    if (!isPlainRecord(value)) throw new TypeError(name + ' snapshot must be a plain record');
    normalizeJson(value);
  }
  let normalizedMergeableFields;
  let normalizedIdentityFields;
  try {
    normalizedMergeableFields = normalizeJson(mergeableFields);
    normalizedIdentityFields = normalizeJson(identityFields);
  } catch {
    throw new TypeError('mergeableFields and identityFields must be dense JSON arrays of field names');
  }
  if (!Array.isArray(normalizedMergeableFields) || !normalizedMergeableFields.every(x => typeof x === 'string')) {
    throw new TypeError('mergeableFields must be an array of field names');
  }
  if (!Array.isArray(normalizedIdentityFields) || !normalizedIdentityFields.every(x => typeof x === 'string')) {
    throw new TypeError('identityFields must be an array of field names');
  }
  const allowed = new Set(normalizedMergeableFields);
  // Built-in identity fields are invariant; caller policy may add, never remove, them.
  const identity = new Set(['id', 'user_id', 'accountId', 'account_id', 'recordId', 'record_id', 'recordType', 'record_type', ...normalizedIdentityFields]);
  const keys = [...new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])].sort();
  const localChangedFields = keys.filter(key => fieldChanged(local, base, key));
  const remoteChangedFields = keys.filter(key => fieldChanged(remote, base, key));

  const identityChanges = [...new Set([...localChangedFields, ...remoteChangedFields])].filter(key => identity.has(key));
  if (identityChanges.length) {
    return { status: 'conflict', localChangedFields, remoteChangedFields, conflicts: identityChanges.map(field => ({ field, reason: 'identity-field-changed' })) };
  }

  if (!localChangedFields.length && !remoteChangedFields.length) {
    return { status: 'unchanged', localChangedFields, remoteChangedFields };
  }
  if (localChangedFields.length && !remoteChangedFields.length) {
    return { status: 'local-only', localChangedFields, remoteChangedFields, candidate: normalizeJson(local), requiresHumanApproval: true };
  }
  if (!localChangedFields.length && remoteChangedFields.length) {
    return { status: 'remote-only', localChangedFields, remoteChangedFields, candidate: normalizeJson(remote), requiresHumanApproval: true };
  }

  const conflicts = [];
  for (const key of keys) {
    const lc = fieldChanged(local, base, key);
    const rc = fieldChanged(remote, base, key);
    if (!lc || !rc) continue;
    if (sameFieldValue(local, remote, key)) continue;
    if (identity.has(key)) conflicts.push({ field: key, reason: 'identity-field-changed' });
    else if (!allowed.has(key)) conflicts.push({ field: key, reason: 'field-not-allowlisted' });
    else conflicts.push({ field: key, reason: 'both-sides-changed-field' });
  }

  const localOnly = localChangedFields.filter(key => !remoteChangedFields.includes(key));
  const remoteOnly = remoteChangedFields.filter(key => !localChangedFields.includes(key));
  for (const key of [...localOnly, ...remoteOnly]) {
    if (identity.has(key)) conflicts.push({ field: key, reason: 'identity-field-changed' });
    else if (!allowed.has(key)) conflicts.push({ field: key, reason: 'field-not-allowlisted' });
  }
  if (conflicts.length) {
    return { status: 'conflict', localChangedFields, remoteChangedFields, conflicts };
  }

  const candidate = normalizeJson(remote);
  for (const key of localOnly) assignField(candidate, local, key);
  return {
    status: 'merge-candidate',
    localChangedFields,
    remoteChangedFields,
    candidate,
    requiresHumanApproval: true
  };
}

module.exports = { analyzeThreeWayConflict };
