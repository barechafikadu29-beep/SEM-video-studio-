'use strict';

// Pure queue helpers. This module has no browser, network, or Supabase dependency.
const VALID_TYPES = new Set(['upsert', 'delete']);
function validRevision(value) { return Number.isSafeInteger(value) && value >= 0; }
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
  if (input.type === 'upsert' && (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload))) throw new TypeError('upsert payload must be an object');
  if (input.type === 'delete' && input.payload !== undefined && input.payload !== null) throw new TypeError('delete payload must be empty');
  const payload = input.type === 'upsert' ? structuredClone(input.payload) : null;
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
  const operation = { ...queue[index], state: 'in-flight', attempts: queue[index].attempts + 1, lastError: null };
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
  return { queue: queue.filter((_, i) => i !== index), acknowledged: true, revision: result.revision };
}
function fail(queue, operationId, error, options = {}) {
  if (!Array.isArray(queue) || !operationId) throw new TypeError('queue and operationId are required');
  const index = queue.findIndex(item => item.operationId === operationId);
  if (index < 0 || queue[index].state !== 'in-flight') return { queue: queue.slice(), updated: false };
  const next = queue.slice();
  next[index] = { ...next[index], state: options.blocked ? 'blocked' : 'retry', lastError: String(error || 'Unknown sync error').slice(0, 500) };
  return { queue: next, updated: true };
}
function forAccount(queue, accountId) {
  if (!Array.isArray(queue)) throw new TypeError('queue must be an array');
  return queue.filter(item => item.accountId === accountId).map(item => ({ ...item }));
}
module.exports = { createOperation, enqueue, claimNext, acknowledge, fail, forAccount };
