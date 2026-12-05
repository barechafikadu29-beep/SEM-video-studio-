'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { indexedDB } = require('fake-indexeddb');
const { createIndexedDbOutbox } = require('../test-online/SEM-Studio-Online/sync-outbox-indexeddb.cjs');
const { createOperation } = require('../test-online/SEM-Studio-Online/sync-outbox-core.cjs');

let dbCounter = 0;
function setup(options = {}) {
  let clock = Date.parse('2026-12-04T06:00:00.000Z');
  let leaseCounter = 0;
  const dbName = 'sem-outbox-test-' + (++dbCounter);
  const outbox = createIndexedDbOutbox({
    indexedDB,
    dbName,
    now: () => new Date(clock).toISOString(),
    leaseMs: 1000,
    createLeaseToken: () => 'lease-' + (++leaseCounter),
    ...options
  });
  return { outbox, dbName, advance(ms) { clock += ms; }, get leaseCount() { return leaseCounter; } };
}
const op = (overrides = {}) => ({
  operationId: 'op-1',
  accountId: 'teacher-A',
  recordId: 'script-1',
  recordType: 'sem_scripts',
  type: 'upsert',
  expectedRevision: 3,
  payload: { title: 'Phonics lesson', parts: [{ text: 'sound /m/' }] },
  ...overrides
});

test('persists immutable queued work across close and reopen', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  await env.outbox.close();
  const reopened = createIndexedDbOutbox({ indexedDB, dbName: env.dbName });
  t.after(() => reopened.close());
  const rows = await reopened.list('teacher-A');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].payload.parts[0].text, 'sound /m/');
  assert.equal(Object.isFrozen(rows[0].payload.parts[0]), true);
  assert.throws(() => { rows[0].payload.parts[0].text = 'tampered'; }, TypeError);
});

test('persists a queued delete across close and reopen without converting it to an upsert', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op({
    operationId: 'delete-plan-1',
    recordId: 'plan-1',
    recordType: 'sem_content_plans',
    type: 'delete',
    expectedRevision: 8,
    payload: null
  }));
  await env.outbox.enqueue(op({
    operationId: 'delete-plan-1',
    accountId: 'teacher-B',
    recordId: 'plan-B',
    recordType: 'sem_content_plans',
    type: 'delete',
    expectedRevision: 2,
    payload: null
  }));
  await env.outbox.close();

  const reopened = createIndexedDbOutbox({ indexedDB, dbName: env.dbName });
  t.after(() => reopened.close());
  const rows = await reopened.list('teacher-A');
  assert.equal(rows.length, 1);
  assert.equal((await reopened.list('teacher-B')).length, 1);
  assert.equal(rows[0].operationId, 'delete-plan-1');
  assert.equal(rows[0].type, 'delete');
  assert.equal(rows[0].recordType, 'sem_content_plans');
  assert.equal(rows[0].recordId, 'plan-1');
  assert.equal(rows[0].expectedRevision, 8);
  assert.equal(rows[0].payload, null);

  const claimed = await reopened.claimNext('teacher-A');
  assert.equal(claimed.operation.type, 'delete');
  assert.equal(claimed.operation.payload, null);
  const otherAccountDelete = await reopened.claimNext('teacher-B');
  assert.equal(otherAccountDelete.operation.recordId, 'plan-B');
  assert.equal(otherAccountDelete.operation.type, 'delete');
});

test('isolates records by account even when operation IDs are equal', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  await env.outbox.enqueue(op({ accountId: 'teacher-B', payload: { title: 'Other account' } }));
  assert.equal((await env.outbox.list('teacher-A')).length, 1);
  assert.equal((await env.outbox.list('teacher-B')).length, 1);
  assert.equal((await env.outbox.claimNext('teacher-B')).operation.accountId, 'teacher-B');
  assert.equal((await env.outbox.claimNext('teacher-A')).operation.accountId, 'teacher-A');
});

test('enqueue is idempotent for identical content and rejects key reuse with changed content', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  assert.equal((await env.outbox.enqueue(op())).inserted, true);
  assert.equal((await env.outbox.enqueue(op())).inserted, false);
  await assert.rejects(env.outbox.enqueue(op({ payload: { title: 'Changed' } })), /idempotency key/);
  assert.equal((await env.outbox.list('teacher-A')).length, 1);
});

test('concurrent claims cannot lease the same operation twice', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  const [first, second] = await Promise.all([
    env.outbox.claimNext('teacher-A'),
    env.outbox.claimNext('teacher-A')
  ]);
  assert.equal([first, second].filter(x => x.operation).length, 1);
  assert.equal([first, second].filter(x => !x.operation).length, 1);
});

test('serializes operations per record and blocks later work behind a blocked operation', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  await env.outbox.enqueue(op({ operationId: 'op-2', payload: { title: 'Later edit' } }));
  await env.outbox.enqueue(op({ operationId: 'op-3', recordId: 'script-2' }));
  const first = (await env.outbox.claimNext('teacher-A')).operation;
  assert.equal(first.operationId, 'op-1');
  const otherRecord = (await env.outbox.claimNext('teacher-A')).operation;
  assert.equal(otherRecord.operationId, 'op-3');
  assert.equal((await env.outbox.claimNext('teacher-A')).operation, null);
  const blocked = await env.outbox.fail('teacher-A', first.operationId, first.leaseToken, 'permission denied', { blocked: true });
  assert.equal(blocked.operation.state, 'blocked');
  assert.equal((await env.outbox.claimNext('teacher-A')).operation, null);
  assert.deepEqual((await env.outbox.list('teacher-A')).map(row => [row.operationId, row.state]), [
    ['op-1', 'blocked'], ['op-2', 'pending'], ['op-3', 'in-flight']
  ]);
});

test('does not silently rebase a later same-record operation after acknowledgement', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  await env.outbox.enqueue(op({ operationId: 'op-2', payload: { title: 'Second edit' } }));
  const first = (await env.outbox.claimNext('teacher-A')).operation;
  const accepted = await env.outbox.acknowledge('teacher-A', first.operationId, first.leaseToken, {
    operationId: first.operationId, accountId: first.accountId,
    recordId: first.recordId, recordType: first.recordType,
    revision: 4, outcome: 'applied', deleted: false
  });
  assert.equal(accepted.acknowledged, true);
  const second = (await env.outbox.claimNext('teacher-A')).operation;
  assert.equal(second.operationId, 'op-2');
  assert.equal(second.expectedRevision, 3,
    'the queue preserves the original revision so server CAS can reject stale work');
});

test('expired in-flight lease is recovered after restart and old lease cannot acknowledge', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  const first = (await env.outbox.claimNext('teacher-A')).operation;
  await env.outbox.close();
  env.advance(1500);
  const reopened = createIndexedDbOutbox({
    indexedDB,
    dbName: env.dbName,
    now: () => new Date(Date.parse('2026-12-04T06:00:00.000Z') + 1500).toISOString(),
    leaseMs: 1000,
    createLeaseToken: () => 'recovered-lease'
  });
  t.after(() => reopened.close());
  const expired = await reopened.acknowledge('teacher-A', 'op-1', first.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'script-1', recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  });
  assert.deepEqual(expired, { acknowledged: false, reason: 'lease-expired' });
  const expiredFailure = await reopened.fail('teacher-A', 'op-1', first.leaseToken, 'late response');
  assert.deepEqual(expiredFailure, { updated: false, reason: 'lease-expired' });
  const recovered = (await reopened.claimNext('teacher-A')).operation;
  assert.equal(recovered.attempts, 2);
  assert.equal(recovered.leaseToken, 'recovered-lease');
  const stale = await reopened.acknowledge('teacher-A', 'op-1', first.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'script-1', recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  });
  assert.deepEqual(stale, { acknowledged: false, reason: 'lease-mismatch' });
  const accepted = await reopened.acknowledge('teacher-A', 'op-1', recovered.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'script-1', recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  });
  assert.equal(accepted.acknowledged, true);
  assert.equal((await reopened.list('teacher-A')).length, 0);
});

test('retry and blocked outcomes are durable and only retry can be claimed', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  await env.outbox.enqueue(op({ operationId: 'op-2', recordId: 'script-2' }));
  const first = (await env.outbox.claimNext('teacher-A')).operation;
  const retry = await env.outbox.fail('teacher-A', first.operationId, first.leaseToken, 'offline');
  assert.equal(retry.operation.state, 'retry');
  const second = (await env.outbox.claimNext('teacher-A')).operation;
  assert.equal(second.operationId, 'op-1');
  const blocked = await env.outbox.fail('teacher-A', second.operationId, second.leaseToken, 'permission denied', { blocked: true });
  assert.equal(blocked.operation.state, 'blocked');
  const next = (await env.outbox.claimNext('teacher-A')).operation;
  assert.equal(next.operationId, 'op-2');
  assert.equal((await env.outbox.claimNext('teacher-A')).operation, null);
});

test('acknowledgement requires matching scope and a strictly newer server revision', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  const claimed = (await env.outbox.claimNext('teacher-A')).operation;
  const wrongOwner = await env.outbox.acknowledge('teacher-A', 'op-1', claimed.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-B', recordId: 'script-1', recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  });
  assert.deepEqual(wrongOwner, { acknowledged: false, reason: 'scope-mismatch' });
  const wrongRecord = await env.outbox.acknowledge('teacher-A', 'op-1', claimed.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'other-script', recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  });
  assert.deepEqual(wrongRecord, { acknowledged: false, reason: 'scope-mismatch' });
  const staleRevision = await env.outbox.acknowledge('teacher-A', 'op-1', claimed.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'script-1', recordType: 'sem_scripts', revision: 3, outcome: 'applied', deleted: false
  });
  assert.deepEqual(staleRevision, { acknowledged: false, reason: 'revision-not-advanced' });
  assert.equal((await env.outbox.list('teacher-A')).length, 1);
  const accepted = await env.outbox.acknowledge('teacher-A', 'op-1', claimed.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'script-1', recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  });
  assert.equal(accepted.acknowledged, true);
  assert.equal((await env.outbox.list('teacher-A')).length, 0);
});

test('rejects invalid timestamps and refuses to reuse an expired lease token', async t => {
  const invalidClock = createIndexedDbOutbox({
    indexedDB,
    dbName: 'sem-outbox-invalid-clock-' + (++dbCounter),
    now: () => 'not-a-date'
  });
  t.after(() => invalidClock.close());
  await assert.rejects(invalidClock.enqueue(op()), /valid date strings/);

  const env = setup({ createLeaseToken: () => 'same-token' });
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  const first = (await env.outbox.claimNext('teacher-A')).operation;
  env.advance(1500);
  await assert.rejects(env.outbox.claimNext('teacher-A'), /new, non-empty string/);
  const rows = await env.outbox.list('teacher-A');
  assert.equal(rows[0].state, 'in-flight');
  assert.equal(rows[0].leaseToken, first.leaseToken);
});

test('routes operations only to the four allowlisted SEM record types', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await assert.rejects(env.outbox.enqueue(op({ recordType: 'users' })), /supported SEM record types/);
  await assert.rejects(env.outbox.enqueue(op({ recordType: '../sem_scripts' })), /supported SEM record types/);
  await env.outbox.enqueue(op({ recordType: 'sem_content_plans', recordId: 'plan-1' }));
  const rows = await env.outbox.list('teacher-A');
  assert.equal(rows[0].recordType, 'sem_content_plans');
  assert.equal(rows.length, 1);
});

test('idempotency fingerprint includes the SEM record type', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  await assert.rejects(
    env.outbox.enqueue(op({ recordType: 'sem_content_plans' })),
    /idempotency key/
  );
});

test('acknowledgement rejects missing operation identity and unknown outcomes without deleting work', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  const claimed = (await env.outbox.claimNext('teacher-A')).operation;
  const base = {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'script-1',
    recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  };
  const missingId = { ...base };
  delete missingId.operationId;
  assert.deepEqual(
    await env.outbox.acknowledge('teacher-A', 'op-1', claimed.leaseToken, missingId),
    { acknowledged: false, reason: 'scope-mismatch' }
  );
  assert.deepEqual(
    await env.outbox.acknowledge('teacher-A', 'op-1', claimed.leaseToken, { ...base, outcome: 'unknown' }),
    { acknowledged: false, reason: 'invalid-outcome' }
  );
  assert.deepEqual(
    await env.outbox.acknowledge('teacher-A', 'op-1', claimed.leaseToken, { ...base, deleted: true }),
    { acknowledged: false, reason: 'result-type-mismatch' }
  );
  assert.equal((await env.outbox.list('teacher-A')).length, 1);
});

test('fails closed when cryptographically secure randomness is unavailable', async t => {
  const env = setup({ crypto: null, createLeaseToken: undefined });
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  await assert.rejects(
    env.outbox.claimNext('teacher-A'),
    /Cryptographically secure randomness is required/
  );
  const rows = await env.outbox.list('teacher-A');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'pending');
});

test('recovers corrupt in-flight lease metadata with a fresh token and diagnostic', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  const first = (await env.outbox.claimNext('teacher-A')).operation;
  await env.outbox.close();

  const openRequest = indexedDB.open(env.dbName, 1);
  const database = await new Promise((resolve, reject) => {
    openRequest.onsuccess = () => resolve(openRequest.result);
    openRequest.onerror = () => reject(openRequest.error);
  });
  await new Promise((resolve, reject) => {
    const tx = database.transaction('operations', 'readwrite');
    const store = tx.objectStore('operations');
    const get = store.get(['teacher-A', 'op-1']);
    get.onsuccess = () => {
      const row = get.result;
      row.leaseUntil = 'not-a-date';
      row.leaseToken = null;
      store.put(row);
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  database.close();

  const recoveredOutbox = createIndexedDbOutbox({
    indexedDB,
    dbName: env.dbName,
    now: () => '2026-12-04T06:00:00.000Z',
    leaseMs: 1000,
    createLeaseToken: () => 'fresh-recovery-token'
  });
  t.after(() => recoveredOutbox.close());
  const recovered = (await recoveredOutbox.claimNext('teacher-A')).operation;
  assert.equal(recovered.attempts, 2);
  assert.equal(recovered.leaseToken, 'fresh-recovery-token');
  assert.equal(recovered.leaseRecoveryReason, 'corrupt-lease-metadata');
  assert.match(recovered.lastError, /corrupt-lease-metadata/);
  const lateAck = await recoveredOutbox.acknowledge('teacher-A', 'op-1', first.leaseToken, {
    operationId: 'op-1', accountId: 'teacher-A', recordId: 'script-1',
    recordType: 'sem_scripts', revision: 4, outcome: 'applied', deleted: false
  });
  assert.deepEqual(lateAck, { acknowledged: false, reason: 'lease-mismatch' });
});


test('rejects payloads larger than the 2 MiB outbox limit', () => {
  assert.throws(
    () => createOperation(op({ payload: { script_text: 'x'.repeat(2 * 1024 * 1024) } })),
    /payload exceeds maximum size of 2 MiB/
  );
  const accepted = createOperation(op({ payload: { script_text: 'x'.repeat(2 * 1024 * 1024 - 64) } }));
  assert.equal(typeof accepted.payload.script_text, 'string');
});


test('rejects cyclic persisted IndexedDB payloads without recursion failure or deletion', async t => {
  const env = setup();
  await env.outbox.enqueue(op());
  await env.outbox.close();

  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(env.dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const tx = database.transaction('operations', 'readwrite');
    const store = tx.objectStore('operations');
    const get = store.get(['teacher-A', 'op-1']);
    get.onsuccess = () => {
      const row = get.result;
      row.payload.self = row.payload;
      store.put(row);
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  database.close();

  const reopened = createIndexedDbOutbox({ indexedDB, dbName: env.dbName });
  t.after(() => reopened.close());
  await assert.rejects(reopened.list('teacher-A'), /payload\.self must not contain circular references/);
  await assert.rejects(reopened.claimNext('teacher-A'), /payload\.self must not contain circular references/);

  const verifyDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(env.dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const persisted = await new Promise((resolve, reject) => {
    const tx = verifyDb.transaction('operations', 'readonly');
    const request = tx.objectStore('operations').get(['teacher-A', 'op-1']);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  verifyDb.close();
  assert.equal(persisted.payload.self, persisted.payload,
    'the corrupt cyclic row must remain available for explicit recovery');
});

test('client clock jumps can cause early or delayed lease recovery; server idempotency remains authoritative', async t => {
  const env = setup();
  t.after(() => env.outbox.close());
  await env.outbox.enqueue(op());
  const first = (await env.outbox.claimNext('teacher-A')).operation;

  env.advance(-60 * 60 * 1000);
  assert.equal((await env.outbox.claimNext('teacher-A')).operation, null,
    'a backward clock jump delays local lease recovery');

  env.advance(2 * 60 * 60 * 1000);
  const recovered = (await env.outbox.claimNext('teacher-A')).operation;
  assert.equal(recovered.attempts, 2);
  assert.notEqual(recovered.leaseToken, first.leaseToken,
    'a forward clock jump can cause an early local retry with a fresh fencing token');
});


test('fails visibly and can retry after IndexedDB open failure', async t => {
  let opens = 0;
  const dbName = 'sem-outbox-open-retry-' + (++dbCounter);
  const flakyIndexedDB = {
    open() {
      opens += 1;
      if (opens === 1) {
        const request = {};
        queueMicrotask(() => {
          request.error = new Error('simulated storage unavailable');
          request.onerror();
        });
        return request;
      }
      return indexedDB.open(dbName, 1);
    }
  };
  const outbox = createIndexedDbOutbox({ indexedDB: flakyIndexedDB, dbName });
  t.after(() => outbox.close());
  await assert.rejects(outbox.list('teacher-A'), /simulated storage unavailable/);
  assert.deepEqual(await outbox.list('teacher-A'), []);
  assert.equal(opens, 2);
});


test('rejects promptly when the browser cannot start an IndexedDB transaction', async t => {
  const brokenIndexedDB = {
    open() {
      const request = {
        result: {
          objectStoreNames: { contains: () => true },
          transaction() { throw new Error('simulated transaction unavailable'); },
          close() {}
        }
      };
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };
  const outbox = createIndexedDbOutbox({ indexedDB: brokenIndexedDB });
  t.after(() => outbox.close());
  await assert.rejects(outbox.list('teacher-A'), /simulated transaction unavailable/);
});

test('rejects when an IndexedDB transaction aborts after it starts', async t => {
  const dbName = 'sem-outbox-transaction-abort-' + (++dbCounter);
  const abortingIndexedDB = {
    open(name, version) {
      const request = indexedDB.open(name, version);
      return new Proxy(request, {
        get(target, property) {
          if (property === 'result') {
            const database = target.result;
            return new Proxy(database, {
              get(dbTarget, dbProperty) {
                if (dbProperty === 'transaction') {
                  return (...args) => {
                    const tx = dbTarget.transaction(...args);
                    queueMicrotask(() => {
                      try { tx.abort(); } catch (_) {}
                    });
                    return tx;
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
          return Reflect.set(target, property, value, target);
        }
      });
    }
  };
  const outbox = createIndexedDbOutbox({ indexedDB: abortingIndexedDB, dbName });
  t.after(() => outbox.close());
  await assert.rejects(outbox.list('teacher-A'), error => error instanceof Error,
    'an abort after transaction startup must reject with an Error');
});



test('malformed persisted payload is rejected by listing and claiming without deleting it', async t => {
  const env = setup();
  await env.outbox.enqueue(op());
  await env.outbox.close();

  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(env.dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const tx = database.transaction('operations', 'readwrite');
    const store = tx.objectStore('operations');
    const get = store.get(['teacher-A', 'op-1']);
    get.onsuccess = () => {
      store.put({ ...get.result, payload: { invalidNumber: NaN } });
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('corruption injection aborted'));
  });
  database.close();

  const reopened = createIndexedDbOutbox({
    indexedDB,
    dbName: env.dbName,
    now: () => '2026-12-04T06:00:00.000Z',
    createLeaseToken: () => 'should-not-claim-corrupt-row'
  });
  t.after(() => reopened.close());

  await assert.rejects(reopened.list('teacher-A'), /payload\.invalidNumber must contain only JSON values/);
  await assert.rejects(reopened.claimNext('teacher-A'), /payload\.invalidNumber must contain only JSON values/);

  const verifyDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(env.dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const persisted = await new Promise((resolve, reject) => {
    const tx = verifyDb.transaction('operations', 'readonly');
    const request = tx.objectStore('operations').get(['teacher-A', 'op-1']);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  verifyDb.close();
  assert.equal(Number.isNaN(persisted.payload.invalidNumber), true,
    'the malformed row must remain available for explicit recovery rather than being silently deleted');
});

test('preserves a quota DOMException when an IndexedDB add throws synchronously', async t => {
  const dbName = 'sem-outbox-quota-' + (++dbCounter);
  const quotaIndexedDB = {
    open(name, version) {
      const request = indexedDB.open(name, version);
      return new Proxy(request, {
        get(target, property) {
          if (property === 'result') {
            const database = target.result;
            return new Proxy(database, {
              get(dbTarget, dbProperty) {
                if (dbProperty === 'transaction') {
                  return (...args) => {
                    const tx = dbTarget.transaction(...args);
                    return new Proxy(tx, {
                      get(txTarget, txProperty) {
                        if (txProperty === 'objectStore') {
                          return storeName => {
                            const store = txTarget.objectStore(storeName);
                            return new Proxy(store, {
                              get(storeTarget, storeProperty) {
                                if (storeProperty === 'add') {
                                  return () => { throw new DOMException('simulated storage quota reached', 'QuotaExceededError'); };
                                }
                                const value = Reflect.get(storeTarget, storeProperty, storeTarget);
                                return typeof value === 'function' ? value.bind(storeTarget) : value;
                              }
                            });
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
        }
      });
    }
  };
  const outbox = createIndexedDbOutbox({ indexedDB: quotaIndexedDB, dbName });
  t.after(() => outbox.close());
  await assert.rejects(outbox.enqueue(op()), error =>
    error && error.name === 'QuotaExceededError' && /quota reached/.test(error.message),
    'quota exhaustion must reject enqueue with the original storage error');
});


test('closing a session preserves its pending queue without exposing it to the next account', async t => {
  const env = setup();
  await env.outbox.enqueue(op({ operationId: 'account-A-pending' }));
  await env.outbox.close();

  const accountB = createIndexedDbOutbox({
    indexedDB,
    dbName: env.dbName,
    now: () => '2026-12-04T06:00:00.000Z',
    createLeaseToken: () => 'account-B-lease'
  });
  t.after(() => accountB.close());
  await accountB.enqueue(op({
    accountId: 'teacher-B',
    operationId: 'account-B-pending',
    recordId: 'script-B',
    payload: { title: 'Account B private draft' }
  }));

  assert.deepEqual(await accountB.list('teacher-B').then(rows => rows.map(row => row.operationId)),
    ['account-B-pending']);
  // The adapter is a storage primitive, not an authentication boundary:
  // callers must derive the accountId from the verified active session and
  // must never let account B request account A's partition.
  assert.equal((await accountB.claimNext('teacher-B')).operation.accountId, 'teacher-B');

  await accountB.close();
  const accountA = createIndexedDbOutbox({
    indexedDB,
    dbName: env.dbName,
    now: () => '2026-12-04T06:00:00.000Z',
    createLeaseToken: () => 'account-A-lease'
  });
  t.after(() => accountA.close());
  const restored = await accountA.list('teacher-A');
  assert.deepEqual(restored.map(row => row.operationId), ['account-A-pending']);
  assert.equal(restored[0].state, 'pending',
    'logging out must not silently delete or claim the previous account queue');
});


test('preserves the original quota error from an asynchronous IndexedDB add request', async t => {
  const dbName = 'sem-outbox-request-quota-' + (++dbCounter);
  const quotaError = new DOMException('simulated asynchronous quota exhaustion', 'QuotaExceededError');
  let activeTransaction;
  const quotaIndexedDB = {
    open(name, version) {
      const request = indexedDB.open(name, version);
      return new Proxy(request, {
        get(target, property) {
          if (property === 'result') {
            const database = target.result;
            return new Proxy(database, {
              get(dbTarget, dbProperty) {
                if (dbProperty === 'transaction') {
                  return (...args) => {
                    activeTransaction = dbTarget.transaction(...args);
                    return new Proxy(activeTransaction, {
                      get(txTarget, txProperty) {
                        if (txProperty === 'objectStore') {
                          return storeName => {
                            const store = txTarget.objectStore(storeName);
                            return new Proxy(store, {
                              get(storeTarget, storeProperty) {
                                if (storeProperty === 'add') {
                                  return () => {
                                    const simulatedRequest = { error: quotaError, onerror: null };
                                    queueMicrotask(() => {
                                      if (typeof simulatedRequest.onerror === 'function') {
                                        simulatedRequest.onerror({ target: simulatedRequest });
                                      }
                                      try { activeTransaction.abort(); } catch (_) {}
                                    });
                                    return simulatedRequest;
                                  };
                                }
                                const value = Reflect.get(storeTarget, storeProperty, storeTarget);
                                return typeof value === 'function' ? value.bind(storeTarget) : value;
                              }
                            });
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
        }
      });
    }
  };
  const outbox = createIndexedDbOutbox({ indexedDB: quotaIndexedDB, dbName });
  t.after(() => outbox.close());
  await assert.rejects(outbox.enqueue(op()), error =>
    error === quotaError && error.name === 'QuotaExceededError',
    'an asynchronous write-request error must reject enqueue with the original DOMException');
});
