'use strict';

// Isolated atomic workspace/tombstone/outbox prototype.
// No network access, Supabase calls, or application integration.
const { createOperation } = require('./sync-outbox-core.cjs');
const RECORD_TYPES = new Set([
  'sem_scripts', 'sem_content_plans', 'sem_media_assets', 'sem_approval_items'
]);
const DB_VERSION = 1;
const STORES = { records: 'records', tombstones: 'tombstones', operations: 'operations' };

function requiredText(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ' is required');
  return value.trim();
}
function validRevision(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('revision must be a non-negative safe integer');
  return value;
}
function jsonClone(value) {
  const validated = createOperation({
    operationId: 'workspace-validation',
    accountId: 'workspace-validation',
    recordId: 'workspace-validation',
    type: 'upsert',
    expectedRevision: 0,
    payload: value
  });
  return structuredClone(validated.payload);
}
function isValidTimestamp(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const hour = Number(hourText), minute = Number(minuteText), second = Number(secondText);
  if (year < 1 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= days[month - 1] && Number.isFinite(Date.parse(value));
}
function validTimestamp(value) {
  if (!isValidTimestamp(value)) {
    throw new TypeError('clock must return a valid date string');
  }
  return value;
}
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}
function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
  });
}

function createIndexedDbWorkspace(options = {}) {
  const indexedDB = options.indexedDB || globalThis.indexedDB;
  if (!indexedDB || typeof indexedDB.open !== 'function') throw new Error('IndexedDB is not available');
  const dbName = options.dbName || 'sem-workspace-prototype';
  const now = options.now || (() => new Date().toISOString());
  let dbPromise;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORES.records)) {
          const store = db.createObjectStore(STORES.records, { keyPath: ['accountId', 'recordType', 'recordId'] });
          store.createIndex('byAccount', 'accountId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.tombstones)) {
          const store = db.createObjectStore(STORES.tombstones, { keyPath: ['accountId', 'recordType', 'recordId'] });
          store.createIndex('byAccount', 'accountId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.operations)) {
          const store = db.createObjectStore(STORES.operations, { keyPath: ['accountId', 'operationId'] });
          store.createIndex('byAccount', 'accountId', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error('Unable to open workspace database'));
      // A blocked open remains pending until other tabs release their handles.
    }).catch(error => { dbPromise = null; throw error; });
    return dbPromise;
  }

  async function run(storeNames, mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      const stores = Object.fromEntries(storeNames.map(name => [name, tx.objectStore(name)]));
      let result;
      let hasResult = false;
      let failure;
      tx.oncomplete = () => {
        if (failure) { reject(failure); return; }
        // A callback attached to an IndexedDB request can throw after the
        // initial work() call has returned. Such an exception does not
        // reliably reject this wrapper promise, so require an explicit result.
        if (!hasResult) {
          reject(new Error('Workspace transaction completed without a result'));
          return;
        }
        resolve(result);
      };
      tx.onabort = () => reject(failure || tx.error || new Error('Workspace transaction aborted'));
      tx.onerror = () => reject(failure || tx.error || new Error('Workspace transaction failed'));
      try {
        work(stores, value => { result = value; hasResult = true; }, error => {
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
    async putRecord(input) {
      const accountId = requiredText(input.accountId, 'accountId');
      const recordType = requiredText(input.recordType, 'recordType');
      const recordId = requiredText(input.recordId, 'recordId');
      if (!RECORD_TYPES.has(recordType)) throw new TypeError('unsupported recordType');
      const revision = validRevision(input.revision);
      const record = jsonClone(input.record);
      if (!record || typeof record !== 'object' || Array.isArray(record)) throw new TypeError('record must be an object');
      if (record.id != null && record.id !== recordId) throw new TypeError('record.id must match recordId');
      const timestamp = validTimestamp(now());
      return run([STORES.records, STORES.tombstones], 'readwrite', (s, set, fail) => {
        const tomb = s.tombstones.get([accountId, recordType, recordId]);
        tomb.onsuccess = () => {
          if (tomb.result) { fail(new Error('record is tombstoned; explicit restore is not supported')); return; }
          s.records.put({ accountId, recordType, recordId, revision, record, updatedAt: timestamp });
          set({ stored: true, revision });
        };
      });
    },

    // Atomic local delete: remove visible row + persist tombstone + durable operation.
    async deleteRecord(input) {
      const accountId = requiredText(input.accountId, 'accountId');
      const recordType = requiredText(input.recordType, 'recordType');
      const recordId = requiredText(input.recordId, 'recordId');
      const operationId = requiredText(input.operationId, 'operationId');
      if (!RECORD_TYPES.has(recordType)) throw new TypeError('unsupported recordType');
      const expectedRevision = validRevision(input.expectedRevision);
      const timestamp = validTimestamp(now());
      return run([STORES.records, STORES.tombstones, STORES.operations], 'readwrite', (s, set, fail) => {
        const key = [accountId, recordType, recordId];
        const existingOp = s.operations.get([accountId, operationId]);
        existingOp.onsuccess = () => {
          if (existingOp.result) {
            const old = existingOp.result;
            if (old.type !== 'delete' || old.recordType !== recordType || old.recordId !== recordId ||
                old.expectedRevision !== expectedRevision) {
              fail(new Error('operationId reused with different delete content'));
              return;
            }
            set({ queued: false, operation: old, tombstone: true });
            return;
          }
          const current = s.records.get(key);
          current.onsuccess = () => {
            const tomb = s.tombstones.get(key);
            tomb.onsuccess = () => {
              if (tomb.result) {
                fail(new Error('record is already tombstoned'));
                return;
              }
              if (!current.result) {
                fail(new Error('record not found in local workspace'));
                return;
              }
              if (current.result.revision !== expectedRevision) {
                fail(new Error('local revision does not match expectedRevision'));
                return;
              }
              const tombstone = { accountId, recordType, recordId, expectedRevision, operationId, createdAt: timestamp };
              const operation = {
                accountId, operationId, recordType, recordId, type: 'delete',
                expectedRevision, payload: null, state: 'pending', attempts: 0, createdAt: timestamp
              };
              s.records.delete(key);
              s.tombstones.add(tombstone);
              s.operations.add(operation);
              set({ queued: true, operation, tombstone: true });
            };
          };
        };
      });
    },

    // Cloud snapshots are advisory: a tombstone always wins, regardless of remote revision.
    async applyRemoteSnapshot(accountIdInput, recordTypeInput, rows) {
      const accountId = requiredText(accountIdInput, 'accountId');
      const recordType = requiredText(recordTypeInput, 'recordType');
      if (!RECORD_TYPES.has(recordType)) throw new TypeError('unsupported recordType');
      if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
      const normalized = rows.map(row => {
        const recordId = requiredText(row.recordId, 'recordId');
        const record = jsonClone(row.record);
        if (!record || typeof record !== 'object' || Array.isArray(record)) {
          throw new TypeError('remote record must be an object');
        }
        if (record.id != null && record.id !== recordId) {
          throw new TypeError('remote record.id must match recordId');
        }
        return {
          recordId,
          revision: validRevision(row.revision),
          record,
          // Validate clocks before opening the transaction. An exception inside
          // an IndexedDB request callback must not leave a partially applied
          // snapshot with an ambiguous completion result.
          updatedAt: validTimestamp(now())
        };
      });
      return run([STORES.records, STORES.tombstones], 'readwrite', (s, set) => {
        let index = 0;
        let accepted = 0;
        const next = () => {
          if (index >= normalized.length) { set({ accepted, ignored: normalized.length - accepted }); return; }
          const row = normalized[index++];
          const key = [accountId, recordType, row.recordId];
          const tomb = s.tombstones.get(key);
          tomb.onsuccess = () => {
            if (tomb.result) { next(); return; }
            // This prototype never overwrites an existing local row from a cloud
            // snapshot. Without base/dirty metadata, remote replacement could
            // destroy a pending local edit. Reconciliation is a separate gate.
            const existing = s.records.get(key);
            existing.onsuccess = () => {
              if (!existing.result) {
                s.records.put({ accountId, recordType, recordId: row.recordId, revision: row.revision, record: row.record, updatedAt: row.updatedAt });
                accepted++;
              }
              next();
            };
          };
        };
        next();
      });
    },

    // Read-only, single-transaction export of the complete local recovery unit.
    // The account partition is a local label, never authorization evidence.
    async exportBackup(accountIdInput, productVersion = 'unknown') {
      const accountId = requiredText(accountIdInput, 'accountId');
      if (typeof productVersion !== 'string' || !productVersion.trim()) {
        throw new TypeError('productVersion must be a non-empty string');
      }
      const createdAt = validTimestamp(now());
      return run([STORES.records, STORES.tombstones, STORES.operations], 'readonly', (s, set, fail) => {
        const requests = {
          records: s.records.getAll(),
          tombstones: s.tombstones.getAll(),
          operations: s.operations.getAll()
        };
        const values = {};
        let completed = 0;
        // Validate the partition key before filtering. A malformed/missing owner
        // cannot safely be assumed to belong to another account.
        const rowsForAccount = rows => rows.map(row => {
          if (!row || typeof row !== 'object' || Array.isArray(row)) {
            throw new TypeError('Backup contains a row without a valid account partition');
          }
          const owner = requiredText(row.accountId, 'stored accountId');
          return owner === accountId ? jsonClone(row) : null;
        }).filter(Boolean);
        const finish = () => {
          if (++completed !== 3) return;
          try {
            const records = rowsForAccount(values.records).map(copy => {
              if (!RECORD_TYPES.has(copy.recordType) || requiredText(copy.recordId, 'recordId') !== copy.recordId ||
                  !Number.isSafeInteger(copy.revision) || copy.revision < 0 ||
                  !copy.record || typeof copy.record !== 'object' || Array.isArray(copy.record) ||
                  (copy.record.id != null && copy.record.id !== copy.recordId) ||
                  !isValidTimestamp(copy.updatedAt)) {
                throw new TypeError('Backup contains an invalid workspace record');
              }
              return copy;
            });
            const tombstones = rowsForAccount(values.tombstones).map(copy => {
              if (!RECORD_TYPES.has(copy.recordType) || !copy.recordId || !copy.operationId ||
                  !Number.isSafeInteger(copy.expectedRevision) || copy.expectedRevision < 0 ||
                  !isValidTimestamp(copy.createdAt)) {
                throw new TypeError('Backup contains an invalid tombstone');
              }
              return copy;
            });
            const pendingOperations = rowsForAccount(values.operations).map(copy => {
              if (!RECORD_TYPES.has(copy.recordType) || !copy.operationId || !copy.recordId ||
                  copy.type !== 'delete' || copy.payload !== null ||
                  !Number.isSafeInteger(copy.expectedRevision) || copy.expectedRevision < 0 ||
                  !['pending', 'retry', 'in-flight', 'blocked'].includes(copy.state) ||
                  !Number.isSafeInteger(copy.attempts) || copy.attempts < 0 ||
                  !Number.isFinite(Date.parse(copy.createdAt))) {
                throw new TypeError('Backup contains an invalid pending operation');
              }
              // A backup is a recovery copy, not a transferable delivery lease.
              // Preserve immutable operation identity/payload; normalize delivery state.
              const { leaseToken, leaseUntil, _leaseRecoveryReason, ...safe } = copy;
              safe.state = 'pending';
              return safe;
            });
            // Every pending delete must still have its matching durable
            // tombstone. Acknowledged tombstones without an operation are valid.
            for (const operation of pendingOperations) {
              const matchingTombstone = tombstones.some(tombstone =>
                tombstone.accountId === operation.accountId &&
                tombstone.recordType === operation.recordType &&
                tombstone.recordId === operation.recordId &&
                tombstone.operationId === operation.operationId &&
                tombstone.expectedRevision === operation.expectedRevision
              );
              if (!matchingTombstone) {
                throw new TypeError('Backup contains a pending delete without its matching tombstone');
              }
            }
            const envelope = {
              format: 'sem-workspace-backup',
              formatVersion: 1,
              createdAt,
              productVersion: productVersion.trim(),
              accountPartition: accountId,
              records,
              tombstones,
              pendingOperations,
              manifest: {
                recordCount: records.length,
                tombstoneCount: tombstones.length,
                pendingOperationCount: pendingOperations.length,
                hasPendingOperations: pendingOperations.length > 0
              },
              integrity: {
                algorithm: 'none',
                readBackValidated: false,
                note: 'No checksum, encryption, authenticity, or cloud-backup claim is provided.'
              }
            };
            const serialized = JSON.stringify(envelope);
            const parsed = JSON.parse(serialized);
            // Validate the serialized representation before reporting export success.
            if (JSON.stringify(parsed) !== serialized ||
                parsed.format !== 'sem-workspace-backup' ||
                parsed.formatVersion !== 1 ||
                parsed.accountPartition !== accountId ||
                parsed.records.length !== records.length ||
                parsed.tombstones.length !== tombstones.length ||
                parsed.pendingOperations.length !== pendingOperations.length) {
              throw new Error('Backup read-back validation failed');
            }
            parsed.integrity.readBackValidated = true;
            const verifiedJson = JSON.stringify(parsed);
            set({ envelope: parsed, serialized: verifiedJson, verified: true });
          } catch (error) {
            fail(error);
          }
        };
        for (const name of Object.keys(requests)) {
          requests[name].onsuccess = () => { values[name] = requests[name].result; finish(); };
          requests[name].onerror = () => fail(requests[name].error || new Error('Backup read failed'));
        }
      });
    },

    // Read-only, single-transaction snapshot for conflict previews.
    // This is a local partition label, not authentication or authorization.
    async readSnapshot(accountIdInput) {
      const accountId = requiredText(accountIdInput, 'accountId');
      const capturedAt = validTimestamp(now());
      return run([STORES.records, STORES.tombstones, STORES.operations], 'readonly', (s, set, fail) => {
        const requests = {
          records: s.records.getAll(),
          tombstones: s.tombstones.getAll(),
          operations: s.operations.getAll()
        };
        const values = {};
        let completed = 0;
        let stopped = false;
        const onlyKeys = (value, allowed, label) => {
          for (const key of Object.keys(value)) {
            if (!allowed.includes(key)) throw new TypeError(label + ' contains unsupported field: ' + key);
          }
        };
        const rowsForAccount = (rows, label) => rows.map(row => {
          if (!row || typeof row !== 'object' || Array.isArray(row)) {
            throw new TypeError('Snapshot contains a row without a valid account partition');
          }
          const owner = requiredText(row.accountId, 'stored accountId');
          if (owner !== row.accountId) throw new TypeError('Snapshot contains a padded account partition');
          return owner === accountId ? jsonClone(row) : null;
        }).filter(Boolean);
        const finish = () => {
          if (stopped || ++completed !== 3) return;
          try {
            const records = rowsForAccount(values.records, 'records').map(copy => {
              onlyKeys(copy, ['accountId', 'recordType', 'recordId', 'revision', 'record', 'updatedAt'], 'Snapshot record metadata');
              if (copy.accountId !== accountId || !RECORD_TYPES.has(copy.recordType) ||
                  requiredText(copy.recordId, 'snapshot.recordId') !== copy.recordId ||
                  !Number.isSafeInteger(copy.revision) || copy.revision < 0 ||
                  !copy.record || typeof copy.record !== 'object' || Array.isArray(copy.record) ||
                  (copy.record.id != null && copy.record.id !== copy.recordId) ||
                  !isValidTimestamp(copy.updatedAt)) {
                throw new TypeError('Snapshot contains an invalid workspace record');
              }
              return copy;
            });
            const tombstones = rowsForAccount(values.tombstones, 'tombstones').map(copy => {
              onlyKeys(copy, ['accountId', 'recordType', 'recordId', 'operationId', 'expectedRevision', 'createdAt'], 'Snapshot tombstone metadata');
              if (copy.accountId !== accountId || !RECORD_TYPES.has(copy.recordType) ||
                  !copy.recordId || requiredText(copy.recordId, 'snapshot.tombstone.recordId') !== copy.recordId ||
                  !copy.operationId || requiredText(copy.operationId, 'snapshot.tombstone.operationId') !== copy.operationId ||
                  !Number.isSafeInteger(copy.expectedRevision) || copy.expectedRevision < 0 ||
                  !isValidTimestamp(copy.createdAt)) {
                throw new TypeError('Snapshot contains an invalid tombstone');
              }
              return copy;
            });
            const pendingOperations = rowsForAccount(values.operations, 'operations').map(copy => {
              if (['leaseToken', 'leaseUntil', '_leaseRecoveryReason'].some(key => Object.hasOwn(copy, key))) {
                // Recovery snapshots never transfer active delivery lease metadata.
                const { leaseToken, leaseUntil, _leaseRecoveryReason, ...safe } = copy;
                copy = safe;
              }
              onlyKeys(copy, ['accountId', 'operationId', 'recordType', 'recordId', 'type', 'expectedRevision', 'payload', 'state', 'attempts', 'createdAt'], 'Snapshot pending operation metadata');
              if (copy.accountId !== accountId || !copy.operationId ||
                  requiredText(copy.operationId, 'snapshot.operationId') !== copy.operationId ||
                  !RECORD_TYPES.has(copy.recordType) || !copy.recordId ||
                  requiredText(copy.recordId, 'snapshot.operation.recordId') !== copy.recordId ||
                  copy.type !== 'delete' || copy.payload !== null ||
                  !Number.isSafeInteger(copy.expectedRevision) || copy.expectedRevision < 0 ||
                  !['pending', 'retry', 'in-flight', 'blocked'].includes(copy.state) ||
                  !Number.isSafeInteger(copy.attempts) || copy.attempts < 0 ||
                  !isValidTimestamp(copy.createdAt)) {
                throw new TypeError('Snapshot contains an invalid pending operation');
              }
              copy.state = 'pending';
              return copy;
            });

            const recordKeys = new Set();
            for (const row of records) {
              const key = JSON.stringify([row.accountId, row.recordType, row.recordId]);
              if (recordKeys.has(key)) throw new TypeError('Snapshot contains duplicate record identities');
              recordKeys.add(key);
            }
            const tombstoneKeys = new Set();
            const tombstoneOperationIds = new Set();
            for (const row of tombstones) {
              const key = JSON.stringify([row.accountId, row.recordType, row.recordId]);
              if (tombstoneKeys.has(key)) throw new TypeError('Snapshot contains duplicate tombstone identities');
              if (tombstoneOperationIds.has(row.operationId)) throw new TypeError('Snapshot contains duplicate tombstone operation IDs');
              tombstoneKeys.add(key);
              tombstoneOperationIds.add(row.operationId);
              if (recordKeys.has(key)) throw new TypeError('Snapshot contains a visible record that is also tombstoned');
            }
            const operationIds = new Set();
            for (const operation of pendingOperations) {
              if (operationIds.has(operation.operationId)) throw new TypeError('Snapshot contains duplicate pending operation IDs');
              operationIds.add(operation.operationId);
              const matching = tombstones.some(tombstone =>
                tombstone.accountId === operation.accountId &&
                tombstone.recordType === operation.recordType &&
                tombstone.recordId === operation.recordId &&
                tombstone.operationId === operation.operationId &&
                tombstone.expectedRevision === operation.expectedRevision
              );
              if (!matching) throw new TypeError('Snapshot contains a pending delete without its matching tombstone');
            }
            const lexical = (a, b) => a < b ? -1 : a > b ? 1 : 0;
            records.sort((a, b) => lexical(
              JSON.stringify([a.recordType, a.recordId]),
              JSON.stringify([b.recordType, b.recordId])
            ));
            tombstones.sort((a, b) => lexical(
              JSON.stringify([a.recordType, a.recordId]),
              JSON.stringify([b.recordType, b.recordId])
            ));
            pendingOperations.sort((a, b) => lexical(a.operationId, b.operationId));
            set({
              accountPartition: accountId,
              snapshotVersion: 'sem-workspace-indexeddb-v1',
              capturedAt,
              complete: true,
              records,
              tombstones,
              pendingOperations
            });
          } catch (error) {
            stopped = true;
            fail(error);
          }
        };
        for (const name of Object.keys(requests)) {
          requests[name].onsuccess = () => { values[name] = requests[name].result; finish(); };
          requests[name].onerror = () => {
            stopped = true;
            fail(requests[name].error || new Error('Workspace snapshot read failed'));
          };
        }
      });
    },

    async listVisible(accountIdInput, recordTypeInput) {
      const accountId = requiredText(accountIdInput, 'accountId');
      const recordType = requiredText(recordTypeInput, 'recordType');
      return run([STORES.records], 'readonly', (s, set, fail) => {
        const req = s.records.index('byAccount').getAll(accountId);
        req.onsuccess = () => {
          try { set(req.result.filter(row => row.recordType === recordType).map(row => jsonClone(row))); }
          catch (error) { fail(error); }
        };
      });
    },

    async listTombstones(accountIdInput) {
      const accountId = requiredText(accountIdInput, 'accountId');
      return run([STORES.tombstones], 'readonly', (s, set, fail) => {
        const req = s.tombstones.index('byAccount').getAll(accountId);
        req.onsuccess = () => {
          try { set(req.result.map(row => jsonClone(row))); }
          catch (error) { fail(error); }
        };
      });
    },

    async listPendingOperations(accountIdInput) {
      const accountId = requiredText(accountIdInput, 'accountId');
      return run([STORES.operations], 'readonly', (s, set, fail) => {
        const req = s.operations.index('byAccount').getAll(accountId);
        req.onsuccess = () => {
          try { set(req.result.map(row => jsonClone(row))); }
          catch (error) { fail(error); }
        };
      });
    },

    // Ack removes only the delivery item. The tombstone intentionally remains.
    async acknowledgeDelete(input) {
      const accountId = requiredText(input.accountId, 'accountId');
      const operationId = requiredText(input.operationId, 'operationId');
      return run([STORES.operations, STORES.tombstones], 'readwrite', (s, set, fail) => {
        const req = s.operations.get([accountId, operationId]);
        req.onsuccess = () => {
          const operation = req.result;
          if (!operation || operation.type !== 'delete') { fail(new Error('delete operation not found')); return; }
          if (input.recordId !== operation.recordId || input.recordType !== operation.recordType ||
              !Number.isSafeInteger(input.revision) || input.revision !== operation.expectedRevision + 1 ||
              input.deleted !== true || !['applied', 'replayed'].includes(input.outcome)) {
            fail(new Error('delete acknowledgement does not match operation'));
            return;
          }
          const key = [accountId, operation.recordType, operation.recordId];
          const tomb = s.tombstones.get(key);
          tomb.onsuccess = () => {
            if (!tomb.result || tomb.result.operationId !== operationId ||
                tomb.result.expectedRevision !== operation.expectedRevision) {
              fail(new Error('matching durable tombstone is missing'));
              return;
            }
            s.operations.delete([accountId, operationId]);
            set({ acknowledged: true, tombstoneRetained: true, outcome: input.outcome });
          };
        };
      });
    },

    close() {
      if (!dbPromise) return Promise.resolve();
      return dbPromise.then(db => { db.close(); dbPromise = null; });
    }
  });
}

module.exports = { createIndexedDbWorkspace, RECORD_TYPES };
