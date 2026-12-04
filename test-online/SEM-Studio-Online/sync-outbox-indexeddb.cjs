'use strict';

// Durable, account-scoped IndexedDB adapter for the isolated SEM outbox.
// This module does not send network requests or call Supabase.
const { createOperation } = require('./sync-outbox-core.cjs');

const DEFAULT_DB_NAME = 'sem-sync-outbox';
const DB_VERSION = 1;
const STORE_NAME = 'operations';
const VALID_RECORD_TYPES = new Set([
  'sem_scripts',
  'sem_content_plans',
  'sem_media_assets',
  'sem_approval_items'
]);

function freezeSnapshot(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) freezeSnapshot(value[key]);
    Object.freeze(value);
  }
  return value;
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function operationFingerprint(operation) {
  return canonical({
    operationId: operation.operationId,
    accountId: operation.accountId,
    recordId: operation.recordId,
    recordType: operation.recordType,
    type: operation.type,
    expectedRevision: operation.expectedRevision,
    payload: operation.payload
  });
}

function cloneForStorage(operation) {
  return structuredClone(operation);
}

function createIndexedDbOutbox(options = {}) {
  const indexedDB = options.indexedDB || globalThis.indexedDB;
  if (!indexedDB || typeof indexedDB.open !== 'function') throw new Error('IndexedDB is not available');
  const dbName = options.dbName || DEFAULT_DB_NAME;
  const now = options.now || (() => new Date().toISOString());
  const leaseMs = options.leaseMs === undefined ? 60000 : options.leaseMs;
  const createLeaseToken = options.createLeaseToken || (() => {
    const cryptoObject = globalThis.crypto;
    return cryptoObject && typeof cryptoObject.randomUUID === 'function'
      ? cryptoObject.randomUUID()
      : 'lease-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  });
  if (!Number.isFinite(leaseMs) || leaseMs < 1000) throw new TypeError('leaseMs must be at least 1000 milliseconds');

  let dbPromise;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          const store = database.createObjectStore(STORE_NAME, { keyPath: ['accountId', 'operationId'] });
          store.createIndex('byAccount', 'accountId', { unique: false });
          store.createIndex('byAccountStateCreated', ['accountId', 'state', 'createdAt'], { unique: false });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          dbPromise = null;
        };
        resolve(database);
      };
      request.onerror = () => reject(request.error || new Error('Unable to open outbox database'));
      request.onblocked = () => reject(new Error('Outbox database upgrade is blocked by another open tab'));
    }).catch(error => {
      dbPromise = null;
      throw error;
    });
    return dbPromise;
  }

  async function transact(mode, start) {
    const database = await open();
    return new Promise((resolve, reject) => {
      let value;
      let failure;
      const tx = database.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      tx.oncomplete = () => failure ? reject(failure) : resolve(value);
      tx.onerror = () => reject(tx.error || failure || new Error('Outbox transaction failed'));
      tx.onabort = () => reject(failure || tx.error || new Error('Outbox transaction aborted'));
      try {
        start(store, result => { value = result; }, error => {
          failure = error;
          try { tx.abort(); } catch (_) {}
        });
      } catch (error) {
        failure = error;
        try { tx.abort(); } catch (_) { reject(error); }
      }
    });
  }

  return Object.freeze({
    async enqueue(input) {
      const normalized = createOperation(input);
      const recordType = typeof input.recordType === 'string' ? input.recordType.trim() : '';
      if (!VALID_RECORD_TYPES.has(recordType)) {
        throw new TypeError('recordType must be one of the supported SEM record types');
      }
      const createdAt = normalized.createdAt || now();
      if (typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) {
        throw new TypeError('createdAt and now() must be valid date strings');
      }
      const candidate = {
        ...normalized,
        recordType,
        createdAt,
        state: 'pending',
        attempts: 0,
        lastError: null,
        leaseToken: null,
        leaseUntil: null
      };
      return transact('readwrite', (store, setResult, fail) => {
        const request = store.get([candidate.accountId, candidate.operationId]);
        request.onsuccess = () => {
          const existing = request.result;
          if (existing) {
            if (operationFingerprint(existing) !== operationFingerprint(candidate)) {
              fail(new Error('idempotency key reused with different operation content'));
              return;
            }
            setResult({ inserted: false, operation: freezeSnapshot(cloneForStorage(existing)) });
            return;
          }
          store.add(candidate);
          setResult({ inserted: true, operation: freezeSnapshot(cloneForStorage(candidate)) });
        };
      });
    },

    async list(accountId) {
      if (typeof accountId !== 'string' || !accountId.trim()) throw new TypeError('accountId is required');
      accountId = accountId.trim();
      return transact('readonly', (store, setResult) => {
        const request = store.index('byAccount').getAll(accountId);
        request.onsuccess = () => {
          const rows = request.result.sort((a, b) =>
            String(a.createdAt).localeCompare(String(b.createdAt)) ||
            a.operationId.localeCompare(b.operationId));
          setResult(rows.map(row => freezeSnapshot(cloneForStorage(row))));
        };
      });
    },

    async claimNext(accountId) {
      if (typeof accountId !== 'string' || !accountId.trim()) throw new TypeError('accountId is required');
      accountId = accountId.trim();
      const nowValue = now();
      const nowMs = Date.parse(nowValue);
      if (!Number.isFinite(nowMs)) throw new TypeError('now() must return a valid ISO date string');
      return transact('readwrite', (store, setResult, fail) => {
        const request = store.index('byAccount').getAll(accountId);
        request.onsuccess = () => {
          const candidate = request.result
            .filter(row => row.state === 'pending' || row.state === 'retry' ||
              (row.state === 'in-flight' && Number.isFinite(Date.parse(row.leaseUntil)) && Date.parse(row.leaseUntil) <= nowMs))
            .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) ||
              a.operationId.localeCompare(b.operationId))[0];
          if (!candidate) {
            setResult({ operation: null });
            return;
          }
          const leaseToken = createLeaseToken();
          if (typeof leaseToken !== 'string' || !leaseToken.trim() || leaseToken === candidate.leaseToken) {
            fail(new Error('lease token must be a new, non-empty string'));
            return;
          }
          const claimed = {
            ...candidate,
            state: 'in-flight',
            attempts: candidate.attempts + 1,
            lastError: null,
            leaseToken,
            leaseUntil: new Date(nowMs + leaseMs).toISOString()
          };
          store.put(claimed);
          setResult({ operation: freezeSnapshot(cloneForStorage(claimed)) });
        };
      });
    },

    async acknowledge(accountId, operationId, leaseToken, result) {
      if (typeof accountId !== 'string' || !accountId.trim() ||
          typeof operationId !== 'string' || !operationId.trim() ||
          typeof leaseToken !== 'string' || !leaseToken.trim() || !result) {
        throw new TypeError('account, operation, lease and result are required');
      }
      accountId = accountId.trim();
      operationId = operationId.trim();
      leaseToken = leaseToken.trim();
      return transact('readwrite', (store, setResult) => {
        const request = store.get([accountId, operationId]);
        request.onsuccess = () => {
          const item = request.result;
          if (!item) { setResult({ acknowledged: false, reason: 'not-found' }); return; }
          if (item.state !== 'in-flight' || item.leaseToken !== leaseToken) {
            setResult({ acknowledged: false, reason: 'lease-mismatch' }); return;
          }
          const leaseExpiry = Date.parse(item.leaseUntil);
          const currentTime = Date.parse(now());
          if (!Number.isFinite(leaseExpiry) || !Number.isFinite(currentTime) || leaseExpiry <= currentTime) {
            setResult({ acknowledged: false, reason: 'lease-expired' }); return;
          }
          if (result.accountId !== item.accountId || result.recordId !== item.recordId ||
              result.recordType !== item.recordType) {
            setResult({ acknowledged: false, reason: 'scope-mismatch' }); return;
          }
          if (!Number.isSafeInteger(result.revision) || result.revision <= item.expectedRevision) {
            setResult({ acknowledged: false, reason: 'revision-not-advanced' }); return;
          }
          store.delete([accountId, operationId]);
          setResult({ acknowledged: true, revision: result.revision });
        };
      });
    },

    async fail(accountId, operationId, leaseToken, error, options = {}) {
      if (typeof accountId !== 'string' || !accountId.trim() ||
          typeof operationId !== 'string' || !operationId.trim() ||
          typeof leaseToken !== 'string' || !leaseToken.trim()) {
        throw new TypeError('account, operation and lease are required');
      }
      accountId = accountId.trim();
      operationId = operationId.trim();
      leaseToken = leaseToken.trim();
      return transact('readwrite', (store, setResult) => {
        const request = store.get([accountId, operationId]);
        request.onsuccess = () => {
          const item = request.result;
          if (!item) { setResult({ updated: false, reason: 'not-found' }); return; }
          if (item.state !== 'in-flight' || item.leaseToken !== leaseToken) {
            setResult({ updated: false, reason: 'lease-mismatch' }); return;
          }
          const leaseExpiry = Date.parse(item.leaseUntil);
          const currentTime = Date.parse(now());
          if (!Number.isFinite(leaseExpiry) || !Number.isFinite(currentTime) || leaseExpiry <= currentTime) {
            setResult({ updated: false, reason: 'lease-expired' }); return;
          }
          const updated = {
            ...item,
            state: options.blocked ? 'blocked' : 'retry',
            lastError: String(error || 'Unknown sync error').slice(0, 500),
            leaseToken: null,
            leaseUntil: null
          };
          store.put(updated);
          setResult({ updated: true, operation: freezeSnapshot(cloneForStorage(updated)) });
        };
      });
    },

    async close() {
      if (!dbPromise) return;
      const database = await dbPromise;
      database.close();
      dbPromise = null;
    }
  });
}

module.exports = { createIndexedDbOutbox };
