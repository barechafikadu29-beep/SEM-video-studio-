'use strict';

// Isolated IndexedDB adapter for the SEM migration lease decision protocol.
// This is a prototype database, not the application's workspace/outbox database.
// IndexedDB serializes readwrite transactions on the same database/store. Each
// lease decision and its corresponding write therefore happen in one transaction.

const {
  decideAcquire,
  decideRenew,
  decideRelease,
  checkFence
} = require('./sync-migration-lease.cjs');

const DB_VERSION = 2;
const LEASE_STORE = 'migrationLeases';
const STAGE_STORE = 'protectedStages';

function requiredText(value, field) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    throw new TypeError('Invalid ' + field);
  }
  return value;
}

function safeNow(clock) {
  const value = clock();
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError('Clock must return a non-negative safe integer');
  }
  return value;
}

function createIndexedDbMigrationLease(options = {}) {
  const factory = Object.prototype.hasOwnProperty.call(options, 'indexedDB')
    ? options.indexedDB
    : globalThis.indexedDB;
  const dbName = options.dbName || 'sem-migration-lease-prototype-default';
  const clock = options.now || Date.now;
  if (!factory || typeof factory.open !== 'function') {
    throw new Error('IndexedDB is unavailable; migration lease adapter is disabled');
  }
  requiredText(dbName, 'dbName');
  if (!dbName.startsWith('sem-migration-lease-prototype-')) {
    throw new TypeError('Database name must use the isolated migration-lease prototype prefix');
  }
  if (typeof clock !== 'function') throw new TypeError('now must be a function');

  let dbPromise = null;
  let closed = false;

  function openDb() {
    if (closed) return Promise.reject(new Error('Migration lease adapter is closed'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let settled = false;
      const request = factory.open(dbName, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(LEASE_STORE)) {
          db.createObjectStore(LEASE_STORE, { keyPath: 'accountId' });
        }
        let stageStore;
        if (!db.objectStoreNames.contains(STAGE_STORE)) {
          stageStore = db.createObjectStore(STAGE_STORE, {
            keyPath: ['accountId', 'migrationId', 'stageId']
          });
        } else {
          stageStore = request.transaction.objectStore(STAGE_STORE);
        }
        // Bound stage reads by both account and migration instead of scanning
        // every account's protected-stage records and filtering in JavaScript.
        if (!stageStore.indexNames.contains('byAccountMigration')) {
          stageStore.createIndex('byAccountMigration', ['accountId', 'migrationId'], {
            unique: false
          });
        }
      };
      request.onblocked = () => {
        if (!settled) {
          settled = true;
          dbPromise = null;
          reject(new Error('Migration lease database upgrade is blocked by another connection'));
        }
      };
      request.onerror = () => {
        if (!settled) {
          settled = true;
          dbPromise = null;
          reject(request.error || new Error('Unable to open migration lease database'));
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (settled) {
          db.close();
          return;
        }
        if (closed) {
          settled = true;
          db.close();
          reject(new Error('Migration lease adapter is closed'));
          return;
        }
        settled = true;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
    });
    return dbPromise;
  }

  function transact(storeNames, mode, start) {
    return openDb().then(db => new Promise((resolve, reject) => {
      let result;
      let failure = null;
      let settled = false;
      let tx;
      try {
        tx = db.transaction(storeNames, mode);
        start(tx, value => { result = value; }, error => {
          failure = error instanceof Error ? error : new Error(String(error));
          try { tx.abort(); } catch (_) { /* transaction may already be inactive */ }
        });
      } catch (error) {
        // If setup queued any requests before throwing, abort the transaction so
        // no queued write can commit after the caller has received a rejection.
        if (tx) {
          try { tx.abort(); } catch (_) { /* transaction may already be inactive */ }
        }
        reject(error);
        return;
      }
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        if (failure) reject(failure);
        else resolve(result);
      };
      tx.onabort = () => {
        if (settled) return;
        settled = true;
        reject(failure || tx.error || new Error('Migration lease transaction aborted'));
      };
      tx.onerror = () => {
        if (!failure && tx.error) failure = tx.error;
      };
    }));
  }

  function mutateLease(request, decide) {
    const accountId = requiredText(request.accountId, 'accountId');
    return transact([LEASE_STORE], 'readwrite', (tx, setResult, fail) => {
      const store = tx.objectStore(LEASE_STORE);
      const get = store.get(accountId);
      get.onerror = () => fail(get.error || new Error('Unable to read migration lease'));
      get.onsuccess = () => {
        try {
          const decision = decide(get.result || null, { ...request, now: safeNow(clock) });
          if (decision.status === 'acquired' || decision.status === 'renewed' ||
              decision.status === 'released') {
            const put = store.put(decision.record);
            put.onerror = () => fail(put.error || new Error('Unable to persist migration lease'));
          }
          setResult(decision);
        } catch (error) {
          fail(error);
        }
      };
    });
  }

  function acquire(request) {
    return mutateLease(request, decideAcquire);
  }

  function renew(request) {
    return mutateLease(request, decideRenew);
  }

  function release(request) {
    return mutateLease(request, decideRelease);
  }

  // The fencing check and protected stage write share one readwrite transaction.
  // This is the only supported path for persisting a migration stage in this
  // prototype; callers must not write protectedStages directly.
  function commitProtectedStage(proof, stage) {
    const accountId = requiredText(proof.accountId, 'accountId');
    const migrationId = requiredText(proof.migrationId, 'migrationId');
    const holderId = requiredText(proof.holderId, 'holderId');
    const stageId = requiredText(stage && stage.stageId, 'stage.stageId');
    if (!stage || stage.accountId !== accountId || stage.migrationId !== migrationId) {
      return Promise.reject(new TypeError('Protected stage identity does not match lease proof'));
    }
    return transact([LEASE_STORE, STAGE_STORE], 'readwrite', (tx, setResult, fail) => {
      const leaseStore = tx.objectStore(LEASE_STORE);
      const get = leaseStore.get(accountId);
      get.onerror = () => fail(get.error || new Error('Unable to read lease for protected stage'));
      get.onsuccess = () => {
        try {
          const now = safeNow(clock);
          const valid = checkFence(get.result || null, {
            accountId,
            migrationId,
            holderId,
            fence: proof.fence,
            now
          });
          if (!valid) {
            setResult({ committed: false, status: 'stale_lease' });
            return;
          }
          const put = tx.objectStore(STAGE_STORE).put({
            ...stage,
            accountId,
            migrationId,
            stageId,
            fence: proof.fence,
            committedAt: now
          });
          put.onerror = () => fail(put.error || new Error('Unable to persist protected stage'));
          setResult({ committed: true, status: 'committed', fence: proof.fence });
        } catch (error) {
          fail(error);
        }
      };
    });
  }

  function readProtectedStages(accountId, migrationId) {
    requiredText(accountId, 'accountId');
    requiredText(migrationId, 'migrationId');
    return transact([STAGE_STORE], 'readonly', (tx, setResult, fail) => {
      const request = tx.objectStore(STAGE_STORE)
        .index('byAccountMigration')
        .getAll([accountId, migrationId]);
      request.onerror = () => fail(request.error || new Error('Unable to read protected stages'));
      request.onsuccess = () => setResult(request.result);
    });
  }

  function close() {
    closed = true;
    if (!dbPromise) return;
    dbPromise.then(db => db.close(), () => {});
    dbPromise = null;
  }

  return Object.freeze({
    acquire,
    renew,
    release,
    commitProtectedStage,
    readProtectedStages,
    close,
    databaseName: dbName
  });
}

module.exports = {
  DB_VERSION,
  LEASE_STORE,
  STAGE_STORE,
  createIndexedDbMigrationLease
};
