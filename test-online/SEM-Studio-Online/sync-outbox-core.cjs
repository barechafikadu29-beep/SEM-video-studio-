'use strict';

// Pure queue helpers. This module has no browser, network, or Supabase dependency.
const VALID_TYPES = new Set(['upsert', 'delete']);
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
function validRevision(value) { return Number.isSafeInteger(value) && value >= 0; }
function cloneJson(value, path = 'payload', seen = new WeakSet(), depth = 0) {
  if (depth > 100) throw new TypeError(path + ' exceeds maximum nesting depth');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object') throw new TypeError(path + ' must contain only JSON values');
  if (seen.has(value)) throw new TypeError(path + ' must not contain circular references');
  seen.add(value);
  let copy;
  if (Array.isArray(value)) {
    if (Reflect.ownKeys(value).some(key => key !== 'length' && (!/^(0|[1-9]\d*)$/.test(String(key)) || Number(key) >= value.length))) throw new TypeError(path + ' arrays must not contain extra properties');
    copy = [];
    for (let i = 0; i < value.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) throw new TypeError(path + ' arrays must not contain empty slots');
      const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
      if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) throw new TypeError(path + ' arrays must contain plain data values');
      copy.push(cloneJson(descriptor.value, path + '[' + i + ']', seen, depth + 1));
    }
  } else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new TypeError(path + ' objects must be plain JSON objects');
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some(key => typeof key !== 'string')) throw new TypeError(path + ' must not contain symbol keys');
    const keys = Object.keys(value);
    if (ownKeys.length !== keys.length) throw new TypeError(path + ' must not contain non-enumerable properties');
    copy = {};
    for (const key of keys.sort()) {
      if (key === '__proto__') throw new TypeError(path + ' must not contain unsafe property names');
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) throw new TypeError(path + ' must contain plain data properties');
      copy[key] = cloneJson(descriptor.value, path + '.' + key, seen, depth + 1);
    }
  }
  seen.delete(value);
  return copy;
}
function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) deepFreeze(value[key], seen);
  return Object.freeze(value);
}
function createOperation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('operation input must be an object');
  for (const key of ['operationId', 'accountId', 'recordId']) if (typeof input[key] !== 'string' || !input[key].trim()) throw new TypeError(key + ' is required');
  if (!VALID_TYPES.has(input.type)) throw new TypeError('type must be upsert or delete');
  if (!validRevision(input.expectedRevision)) throw new TypeError('expectedRevision must be a non-negative safe integer');
  if (input.createdAt != null && typeof input.createdAt !== 'string') throw new TypeError('createdAt must be a string or null');
  if (input.type === 'upsert' && (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload))) throw new TypeError('upsert payload must be an object');
  if (input.type === 'delete' && input.payload !== undefined && input.payload !== null) throw new TypeError('delete payload must be empty');
  const payload = input.type === 'upsert' ? cloneJson(input.payload) : null;
  if (payload !== null) {
    const payloadBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
    if (payloadBytes > MAX_PAYLOAD_BYTES) throw new TypeError('payload exceeds maximum size of 2 MiB');
  }
  return deepFreeze({ operationId: input.operationId.trim(), accountId: input.accountId.trim(), recordId: input.recordId.trim(), type: input.type, expectedRevision: input.expectedRevision, payload, state: 'pending', attempts: 0, createdAt: input.createdAt || null, lastError: null });
}
function enqueue(queue, operation) {
  if (!Array.isArray(queue)) throw new TypeError('queue must be an array');
  const normalized = createOperation(operation);
  const existing = queue.find(item => item.operationId === normalized.operationId);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(normalized)) throw new Error('idempotency key reused with different operation');
    return { queue: queue.slice(), operation: existing, inserted: false };
  }
  return { queue: [...queue, normalized], operation: normalized, inserted: true };
}
function claimNext(queue, accountId) {
  if (!Array.isArray(queue) || typeof accountId !== 'string' || !accountId) throw new TypeError('queue and accountId are required');
  const index = queue.findIndex(item => item.accountId === accountId && (item.state === 'pending' || item.state === 'retry'));
  if (index < 0) return { queue: queue.slice(), operation: null };
  const operation = Object.freeze({ ...queue[index], state: 'in-flight', attempts: queue[index].attempts + 1, lastError: null });
  const next = queue.slice(); next[index] = operation;
  return { queue: next, operation };
}
function acknowledge(queue, operationId, result) {
  if (!Array.isArray(queue) || !operationId || !result || !validRevision(result.revision)) throw new TypeError('valid acknowledgement required');
  const index = queue.findIndex(item => item.operationId === operationId);
  if (index < 0) return { queue: queue.slice(), acknowledged: false, reason: 'not-found' };
  const item = queue[index];
  if (item.state !== 'in-flight') return { queue: queue.slice(), acknowledged: false, reason: 'not-in-flight' };
  if (result.accountId !== item.accountId || result.recordId !== item.recordId) return { queue: queue.slice(), acknowledged: false, reason: 'scope-mismatch' };
  if (result.revision <= item.expectedRevision) return { queue: queue.slice(), acknowledged: false, reason: 'revision-not-advanced' };
  if (typeof result.deleted !== 'boolean' || result.deleted !== (item.type === 'delete')) return { queue: queue.slice(), acknowledged: false, reason: 'result-type-mismatch' };
  return { queue: queue.filter((_, i) => i !== index), acknowledged: true, revision: result.revision };
}
function fail(queue, operationId, error, options = {}) {
  if (!Array.isArray(queue) || !operationId) throw new TypeError('queue and operationId are required');
  const index = queue.findIndex(item => item.operationId === operationId);
  if (index < 0 || queue[index].state !== 'in-flight') return { queue: queue.slice(), updated: false };
  const next = queue.slice();
  next[index] = Object.freeze({ ...next[index], state: options.blocked ? 'blocked' : 'retry', lastError: String(error || 'Unknown sync error').slice(0, 500) });
  return { queue: next, updated: true };
}
function forAccount(queue, accountId) {
  if (!Array.isArray(queue)) throw new TypeError('queue must be an array');
  return queue.filter(item => item.accountId === accountId).map(item => Object.freeze({ ...item }));
}
module.exports = { createOperation, enqueue, claimNext, acknowledge, fail, forAccount };
