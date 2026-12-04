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

function freezeSnapshot(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Object.keys(value)) freezeSnapshot(value[key], seen);
  return Object.freeze(value);
}

function canonical(value, ancestors = new WeakSet()) {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  if (ancestors.has(value)) throw new TypeError('stored operation contains circular data');
  ancestors.add(value);
  let result;
  if (Array.isArray(value)) {
    result = '[' + value.map(item => canonical(item, ancestors)).join(',') + ']';
  } else {
    result = '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + canonical(value[key], ancestors)
    ).join(',') + '}';
  }
  ancestors.delete(value);
  return result;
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

function validateStoredRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new TypeError('Stored outbox row is not a valid operation object');
  }
  const normalized = createOperation(row);
  if (!VALID_RECORD_TYPES.has(row.recordType)) {
    throw new TypeError('Stored outbox operation has an unsupported recordType');
  }
  if (!['pending', 'retry', 'in-flight', 'blocked'].includes(row.state)) {
    throw new TypeError('Stored outbox operation has an invalid state');
  }
  if (!Number.isSafeInteger(row.attempts) || row.attempts < 0) {
    throw new TypeError('Stored outbox operation has an invalid attempts count');
  }
  if (typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt))) {
    throw new TypeError('Stored outbox operation has an invalid createdAt timestamp');
  }
  if (normalized.operationId !== row.operationId ||
      normalized.accountId !== row.accountId ||
      normalized.recordId !== row.recordId) {
    throw new TypeError('Stored outbox operation identity is not normalized');
  }
  return row;
}

function createIndexedDbOutbox(options = {}) {
  const indexedDB = options.indexedDB || globalThis.indexedDB;
  if (!indexedDB || typeof indexedDB.open !== 'function') throw new Error('IndexedDB is not available');
  const dbName = options.dbName || DEFAULT_DB_NAME;
  const dbVersion = options.dbVersion === undefined ? DB_VERSION : options.dbVersion;
  if (!Number.isSafeInteger(dbVersion) || dbVersion < 1) throw new TypeError('dbVersion must be a positive safe integer');
  const now = options.now || (() => new Date().toISOString());
  const leaseMs = options.leaseMs === undefined ? 60000 : options.leaseMs;
  const createLeaseToken = options.createLeaseToken || (() => {
    const cryptoObject = options.crypto === undefined ? globalThis.crypto : options.crypto;
    if (cryptoObject && typeof cryptoObject.randomUUID === 'function') {
      return cryptoObject.randomUUID();
    }
    if (cryptoObject && typeof cryptoObject.getRandomValues === 'function') {
      const bytes = new Uint8Array(32);
      cryptoObject.getRandomValues(bytes);
      return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }
    throw new Error('Cryptographically secure randomness is required to create a lease token');
  });
  if (!Number.isFinite(leaseMs) || leaseMs < 1000) throw new TypeError('leaseMs must be at least 1000 milliseconds');

  let dbPromise;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, dbVersion);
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
      // `blocked` is a notification, not a terminal failure. Keep the open
      // request pending; it may succeed after older tabs close their handles.
      request.onblocked = event => {
        if (typeof options.onBlocked === 'function') options.onBlocked(event);
      };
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
      tx.onerror = event => reject(failure || (event && event.target && event.target.error) || tx.error || new Error('Outbox transaction failed'));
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
          try {
            const addRequest = store.add(candidate);
            addRequest.onerror = () => fail(addRequest.error || new Error('Unable to persist outbox operation'));
            setResult({ inserted: true, operation: freezeSnapshot(cloneForStorage(candidate)) });
          } catch (error) {
            fail(error);
          }
        };
      });
    },

    async list(accountId) {
      if (typeof accountId !== 'string' || !accountId.trim()) throw new TypeError('accountId is required');
      accountId = accountId.trim();
      return transact('readonly', (store, setResult, fail) => {
        const request = store.index('byAccount').getAll(accountId);
        request.onsuccess = () => {
          try {
            const rows = request.result.map(validateStoredRow).sort((a, b) =>
              String(a.createdAt).localeCompare(String(b.createdAt)) ||
              String(a.operationId).localeCompare(String(b.operationId)));
            setResult(rows.map(row => freezeSnapshot(cloneForStorage(row))));
          } catch (error) {
            // Preserve suspect rows for diagnosis/recovery; never silently drop
            // or dispatch malformed local work.
            fail(error);
          }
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
          let storedRows;
          try {
            storedRows = request.result.map(validateStoredRow);
          } catch (error) {
            fail(error);
            return;
          }
          const leaseCheckedRows = storedRows.map(row => {
            if (row.state !== 'in-flight') return row;
            const expiry = Date.parse(row.leaseUntil);
            const tokenValid = typeof row.leaseToken === 'string' && row.leaseToken.trim().length > 0;
            if (!Number.isFinite(expiry) || !tokenValid) {
              return { ...row, _leaseRecoveryReason: 'corrupt-lease-metadata' };
            }
            if (expiry <= nowMs) {
              return { ...row, _leaseRecoveryReason: 'expired-lease' };
            }
            return row;
          });
          // Serialize delivery per record. A second operation for the same
          // record must not race an in-flight mutation or bypass a blocked one.
          const recordKey = row => JSON.stringify([row.recordType, row.recordId]);
          const busyRecords = new Set(leaseCheckedRows
            .filter(row => row.state === 'in-flight' && !row._leaseRecoveryReason)
            .map(recordKey));
          const blockedRecords = new Set(leaseCheckedRows
            .filter(row => row.state === 'blocked')
            .map(recordKey));
          const candidate = leaseCheckedRows
            .filter(row => {
              const recoverableLease = row.state === 'in-flight' && Boolean(row._leaseRecoveryReason);
              const ready = row.state === 'pending' || row.state === 'retry' || recoverableLease;
              if (!ready) return false;
              const key = recordKey(row);
              if (busyRecords.has(key) && !recoverableLease) return false;
              if (blockedRecords.has(key) && row.state !== 'blocked') return false;
              return true;
            })
            .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) ||
              a.operationId.localeCompare(b.operationId))[0];
          if (!candidate) {
            setResult({ operation: null });
            return;
          }
          let leaseToken;
          try {
            leaseToken = createLeaseToken();
          } catch (error) {
            fail(error);
            return;
          }
          if (typeof leaseToken !== 'string' || !leaseToken.trim() || leaseToken === candidate.leaseToken) {
            fail(new Error('lease token must be a new, non-empty string'));
            return;
          }
          const recoveryReason = candidate._leaseRecoveryReason || null;
          const claimed = {
            ...candidate,
            _leaseRecoveryReason: undefined,
            state: 'in-flight',
            attempts: candidate.attempts + 1,
            lastError: recoveryReason
              ? ('Lease recovery: ' + recoveryReason).slice(0, 500)
              : null,
            leaseRecoveryReason: recoveryReason,
            leaseToken,
            leaseUntil: new Date(nowMs + leaseMs).toISOString()
          };
          delete claimed._leaseRecoveryReason;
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
          if (result.operationId !== item.operationId ||
              result.accountId !== item.accountId ||
              result.recordId !== item.recordId ||
              result.recordType !== item.recordType) {
            setResult({ acknowledged: false, reason: 'scope-mismatch' }); return;
          }
          if (result.outcome !== 'applied' && result.outcome !== 'replayed') {
            setResult({ acknowledged: false, reason: 'invalid-outcome' }); return;
          }
          if (!Number.isSafeInteger(result.revision) || result.revision <= item.expectedRevision) {
            setResult({ acknowledged: false, reason: 'revision-not-advanced' }); return;
          }
          const expectedDeleted = item.type === 'delete';
          if (typeof result.deleted !== 'boolean' || result.deleted !== expectedDeleted) {
            setResult({ acknowledged: false, reason: 'result-type-mismatch' }); return;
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
