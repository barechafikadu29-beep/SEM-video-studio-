'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { indexedDB } = require('fake-indexeddb');
const { checkFence } = require('../test-online/SEM-Studio-Online/sync-migration-lease.cjs');
const {
  createIndexedDbMigrationLease,
  LEASE_STORE,
  STAGE_STORE
} = require('../test-online/SEM-Studio-Online/sync-migration-lease-indexeddb.cjs');

let sequence = 0;
function setup(start = 10000) {
  let now = start;
  const dbName = 'sem-migration-lease-prototype-unit-' + (++sequence);
  const adapter = createIndexedDbMigrationLease({
    indexedDB,
    dbName,
    now: () => now
  });
  return {
    adapter,
    dbName,
    setNow(value) { now = value; }
  };
}

test('two concurrent IndexedDB acquisitions serialize and exactly one tab wins', async () => {
  const a = setup();
  const b = createIndexedDbMigrationLease({
    indexedDB,
    dbName: a.dbName,
    now: () => 10000
  });
  const [one, two] = await Promise.all([
    a.adapter.acquire({ accountId: 'A', migrationId: 'migration-1', holderId: 'tab-1', durationMs: 30000 }),
    b.acquire({ accountId: 'A', migrationId: 'migration-2', holderId: 'tab-2', durationMs: 30000 })
  ]);
  assert.deepEqual([one.status, two.status].sort(), ['acquired', 'busy']);
  a.adapter.close();
  b.close();
});

test('lease is isolated by account and same-account migration IDs are mutually exclusive', async () => {
  const a = setup();
  const first = await a.adapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 30000 });
  const otherAccount = await a.adapter.acquire({ accountId: 'B', migrationId: 'm2', holderId: 'tab-2', durationMs: 30000 });
  const competing = await a.adapter.acquire({ accountId: 'A', migrationId: 'm3', holderId: 'tab-3', durationMs: 30000 });
  assert.equal(first.status, 'acquired');
  assert.equal(otherAccount.status, 'acquired');
  assert.equal(competing.status, 'busy');
  a.adapter.close();
});

test('expired lease takeover increments the fence and blocks stale protected writes', async () => {
  const a = setup(1000);
  const first = await a.adapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 1000 });
  a.setNow(2000);
  const second = await a.adapter.acquire({ accountId: 'A', migrationId: 'm2', holderId: 'tab-2', durationMs: 5000 });
  assert.equal(second.record.fence, first.record.fence + 1);

  const stale = await a.adapter.commitProtectedStage(
    { accountId: 'A', migrationId: 'm1', holderId: 'tab-1', fence: first.record.fence },
    { accountId: 'A', migrationId: 'm1', stageId: 'captured', value: 'stale' }
  );
  const current = await a.adapter.commitProtectedStage(
    { accountId: 'A', migrationId: 'm2', holderId: 'tab-2', fence: second.record.fence },
    { accountId: 'A', migrationId: 'm2', stageId: 'captured', value: 'current' }
  );
  assert.deepEqual(stale, { committed: false, status: 'stale_lease' });
  assert.equal(current.committed, true);
  const rows = await a.adapter.readProtectedStages('A', 'm2');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].value, 'current');
  a.adapter.close();
});


test('protected-stage reads use the compound account and migration index', async () => {
  const a = setup(1000);
  const firstA = await a.adapter.acquire({
    accountId: 'A', migrationId: 'm1', holderId: 'a-tab-1', durationMs: 1000
  });
  await a.adapter.commitProtectedStage(
    { accountId: 'A', migrationId: 'm1', holderId: 'a-tab-1', fence: firstA.record.fence },
    { accountId: 'A', migrationId: 'm1', stageId: 'stage-a1', value: 'A/m1' }
  );

  a.setNow(2000);
  const secondA = await a.adapter.acquire({
    accountId: 'A', migrationId: 'm2', holderId: 'a-tab-2', durationMs: 5000
  });
  await a.adapter.commitProtectedStage(
    { accountId: 'A', migrationId: 'm2', holderId: 'a-tab-2', fence: secondA.record.fence },
    { accountId: 'A', migrationId: 'm2', stageId: 'stage-a2', value: 'A/m2' }
  );
  const firstB = await a.adapter.acquire({
    accountId: 'B', migrationId: 'm1', holderId: 'b-tab-1', durationMs: 5000
  });
  await a.adapter.commitProtectedStage(
    { accountId: 'B', migrationId: 'm1', holderId: 'b-tab-1', fence: firstB.record.fence },
    { accountId: 'B', migrationId: 'm1', stageId: 'stage-b1', value: 'B/m1' }
  );

  assert.deepEqual((await a.adapter.readProtectedStages('A', 'm1')).map(row => row.value), ['A/m1']);
  assert.deepEqual((await a.adapter.readProtectedStages('A', 'm2')).map(row => row.value), ['A/m2']);
  assert.deepEqual((await a.adapter.readProtectedStages('B', 'm1')).map(row => row.value), ['B/m1']);
  a.adapter.close();
});

test('transaction abort rejects instead of reporting a protected stage commit', async () => {
  const a = setup();
  const lease = await a.adapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 30000 });
  await assert.rejects(a.adapter.commitProtectedStage(
    { accountId: 'A', migrationId: 'm1', holderId: 'tab-1', fence: lease.record.fence },
    { accountId: 'A', migrationId: 'm1', stageId: 'bad-clone', value: () => 'not cloneable' }
  ));
  assert.deepEqual(await a.adapter.readProtectedStages('A', 'm1'), []);
  a.adapter.close();
});


test('synchronous quota-style stage write failure aborts without persisting a partial stage', async () => {
  const dbName = 'sem-migration-lease-prototype-quota-' + (++sequence);
  const quotaFactory = {
    open(name, version) {
      const request = indexedDB.open(name, version);
      return new Proxy(request, {
        get(target, property) {
          if (property === 'result') {
            const db = target.result;
            return new Proxy(db, {
              get(dbTarget, dbProperty) {
                if (dbProperty === 'transaction') {
                  return (...args) => {
                    const tx = dbTarget.transaction(...args);
                    return new Proxy(tx, {
                      get(txTarget, txProperty) {
                        if (txProperty === 'objectStore') {
                          return storeName => {
                            const store = txTarget.objectStore(storeName);
                            if (storeName !== STAGE_STORE) return store;
                            return new Proxy(store, {
                              get(storeTarget, storeProperty) {
                                if (storeProperty === 'put') {
                                  return () => {
                                    throw new DOMException('Simulated quota exhaustion', 'QuotaExceededError');
                                  };
                                }
                                return Reflect.get(storeTarget, storeProperty, storeTarget);
                              }
                            });
                          };
                        }
                        return Reflect.get(txTarget, txProperty, txTarget);
                      }
                    });
                  };
                }
                return Reflect.get(dbTarget, dbProperty, dbTarget);
              }
            });
          }
          return Reflect.get(target, property, target);
        },
        set(target, property, value) {
          return Reflect.set(target, property, value, target);
        }
      });
    }
  };
  const adapter = createIndexedDbMigrationLease({
    indexedDB: quotaFactory,
    dbName,
    now: () => 1000
  });
  const lease = await adapter.acquire({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 5000
  });
  await assert.rejects(
    adapter.commitProtectedStage(
      { accountId: 'A', migrationId: 'm1', holderId: 'tab-1', fence: lease.record.fence },
      { accountId: 'A', migrationId: 'm1', stageId: 'quota-failure', value: 'must-not-commit' }
    ),
    error => error.name === 'QuotaExceededError'
  );
  assert.deepEqual(await adapter.readProtectedStages('A', 'm1'), []);
  adapter.close();
});

test('malformed proof and mismatched stage identity fail closed', async () => {
  const a = setup();
  await assert.rejects(a.adapter.commitProtectedStage(
    { accountId: 'A', migrationId: 'm1', holderId: 'tab-1', fence: 1 },
    { accountId: 'B', migrationId: 'm1', stageId: 'wrong-account' }
  ));
  await assert.rejects(a.adapter.acquire({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 500
  }));
  a.adapter.close();
});

test('adapter reports unavailable IndexedDB and supports explicit close', async () => {
  assert.throws(() => createIndexedDbMigrationLease({ indexedDB: null }), /unavailable/);
  const a = setup();
  a.adapter.close();
  await assert.rejects(a.adapter.acquire({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 1000
  }), /closed/);
});

test('adapter creates only its isolated lease and protected-stage stores', async () => {
  const a = setup();
  await a.adapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 30000 });
  const request = indexedDB.open(a.dbName);
  const schema = await new Promise((resolve, reject) => {
    request.onsuccess = () => {
      const db = request.result;
      const result = {
        stores: Array.from(db.objectStoreNames).sort(),
        stageIndexes: Array.from(db.transaction(STAGE_STORE, 'readonly')
          .objectStore(STAGE_STORE).indexNames).sort()
      };
      db.close();
      resolve(result);
    };
    request.onerror = () => reject(request.error);
  });
  assert.deepEqual(schema.stores, [LEASE_STORE, STAGE_STORE].sort());
  assert.deepEqual(schema.stageIndexes, ['byAccountMigration']);
  a.adapter.close();
});


test('version-1 prototype database upgrades its stage index without losing rows', async () => {
  const dbName = 'sem-migration-lease-prototype-v1-upgrade-' + (++sequence);
  const legacyRequest = indexedDB.open(dbName, 1);
  await new Promise((resolve, reject) => {
    legacyRequest.onupgradeneeded = () => {
      const db = legacyRequest.result;
      db.createObjectStore(LEASE_STORE, { keyPath: 'accountId' });
      const stages = db.createObjectStore(STAGE_STORE, {
        keyPath: ['accountId', 'migrationId', 'stageId']
      });
      stages.put({
        accountId: 'A', migrationId: 'legacy-migration',
        stageId: 'legacy-stage', payload: 'preserved'
      });
    };
    legacyRequest.onsuccess = () => {
      legacyRequest.result.close();
      resolve();
    };
    legacyRequest.onerror = () => reject(legacyRequest.error);
  });

  const adapter = createIndexedDbMigrationLease({
    indexedDB,
    dbName,
    now: () => 1000
  });
  const rows = await adapter.readProtectedStages('A', 'legacy-migration');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].payload, 'preserved');

  const upgradedRequest = indexedDB.open(dbName);
  const version = await new Promise((resolve, reject) => {
    upgradedRequest.onsuccess = () => {
      const db = upgradedRequest.result;
      const result = {
        version: db.version,
        indexes: Array.from(db.transaction(STAGE_STORE, 'readonly')
          .objectStore(STAGE_STORE).indexNames)
      };
      db.close();
      resolve(result);
    };
    upgradedRequest.onerror = () => reject(upgradedRequest.error);
  });
  assert.equal(version.version, 2);
  assert.deepEqual(version.indexes, ['byAccountMigration']);
  adapter.close();
});

test('adapter renewal and release persist transactionally and preserve fence history', async () => {
  const a = setup(10000);
  const first = await a.adapter.acquire({ accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 30000 });
  a.setNow(20000);
  const renewed = await a.adapter.renew({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1',
    fence: first.record.fence, durationMs: 30000
  });
  assert.equal(renewed.status, 'renewed');
  assert.equal(renewed.record.leaseUntil, 50000);
  const released = await a.adapter.release({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1', fence: first.record.fence
  });
  assert.equal(released.status, 'released');
  const next = await a.adapter.acquire({
    accountId: 'A', migrationId: 'm2', holderId: 'tab-2', durationMs: 30000
  });
  assert.equal(next.record.fence, first.record.fence + 1);
  a.adapter.close();
});

test('open failure and blocked database upgrade reject instead of proceeding', async () => {
  const openFailure = createIndexedDbMigrationLease({
    indexedDB: { open() { throw new DOMException('Storage unavailable', 'QuotaExceededError'); } },
    dbName: 'sem-migration-lease-prototype-open-failure'
  });
  await assert.rejects(openFailure.acquire({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 1000
  }), error => error.name === 'QuotaExceededError');

  const blocked = createIndexedDbMigrationLease({
    indexedDB: {
      open() {
        const request = {};
        queueMicrotask(() => request.onblocked && request.onblocked());
        return request;
      }
    },
    dbName: 'sem-migration-lease-prototype-blocked-open'
  });
  await assert.rejects(blocked.acquire({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 1000
  }), /blocked/);
});

test('fencing remains effective if the injected clock moves backwards after takeover', async () => {
  const a = setup(1000);
  const old = await a.adapter.acquire({
    accountId: 'A', migrationId: 'old', holderId: 'old-tab', durationMs: 1000
  });
  a.setNow(2000);
  const current = await a.adapter.acquire({
    accountId: 'A', migrationId: 'new', holderId: 'new-tab', durationMs: 5000
  });
  a.setNow(500);
  assert.equal(checkFence(current.record, {
    accountId: 'A', migrationId: 'old', holderId: 'old-tab',
    fence: old.record.fence, now: 500
  }), false);
  assert.equal(checkFence(current.record, {
    accountId: 'A', migrationId: 'new', holderId: 'new-tab',
    fence: current.record.fence, now: 500
  }), true);
  a.adapter.close();
});


test('synchronous transaction setup failure aborts the opened transaction', async () => {
  let abortCalls = 0;
  const factory = {
    open(name, version) {
      const request = indexedDB.open(name, version);
      return new Proxy(request, {
        get(target, property) {
          if (property === 'result') {
            const db = target.result;
            return new Proxy(db, {
              get(dbTarget, dbProperty) {
                if (dbProperty === 'transaction') {
                  return (...args) => {
                    const tx = dbTarget.transaction(...args);
                    return new Proxy(tx, {
                      get(txTarget, txProperty) {
                        if (txProperty === 'objectStore') {
                          return () => { throw new Error('injected transaction setup failure'); };
                        }
                        if (txProperty === 'abort') {
                          return () => {
                            abortCalls += 1;
                            return txTarget.abort();
                          };
                        }
                        const value = Reflect.get(txTarget, txProperty, txTarget);
                        return typeof value === 'function' ? value.bind(txTarget) : value;
                      }
                    });
                  };
                }
                const value = Reflect.get(dbTarget, dbProperty, dbTarget);
                return typeof value === 'function' ? value.bind(dbTarget) : value;
              }
            });
          }
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
        set(target, property, value) {
          target[property] = value;
          return true;
        }
      });
    }
  };
  const adapter = createIndexedDbMigrationLease({
    indexedDB: factory,
    dbName: 'sem-migration-lease-prototype-setup-abort'
  });
  await assert.rejects(adapter.acquire({
    accountId: 'A', migrationId: 'm1', holderId: 'tab-1', durationMs: 1000
  }), /injected transaction setup failure/);
  assert.equal(abortCalls, 1);
  adapter.close();
});
