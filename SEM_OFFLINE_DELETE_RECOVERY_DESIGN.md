# SEM Offline Delete Recovery — Engineering Design

**Status:** Design proposal; no application integration or production authorization  
**Date:** 2026-12-05  
**Scope:** SEM Studio content-plan deletion, IndexedDB outbox, server revision/tombstone contract  
**Safety:** This document does not authorize a migration, deployment, direct-writer cutover, or live Supabase change.

## 1. Confirmed current behavior

The current development application at `test-online/SEM-Studio-Online/index.html` has this behavior:

1. `removePlan(id)` removes the plan from `data.plans`.
2. It immediately writes the modified collection to account-scoped localStorage and rerenders.
3. For UUID records, it sends a direct Supabase `DELETE` filtered by both `id` and the captured `user_id`.
4. If the request fails, it reports a sync issue and alerts the user, but it does not persist a retryable delete operation or a tombstone.
5. `loadCloud()` merges remote rows first and then appends local rows whose IDs are absent remotely. A failed deletion can therefore be reintroduced from cloud, and a stale local row can also be uploaded by the subsequent full-collection sync.

The session fence protects account transitions and stale callbacks; it does not provide durable delete recovery, conflict resolution, or server-side revision control.

## 2. Existing reusable capability

The isolated `sync-outbox-indexeddb.cjs` adapter already supports `type: 'delete'` with `payload: null`, stable operation IDs, expected revisions, account partitioning, per-record delivery serialization, retry/blocked states, leases, and strict acknowledgement checks. Its tests already cover queued-delete persistence across close/reopen.

This adapter remains disconnected from the application. Its local `accountId` is a partition key, never proof of authorization. No live network sender should be added until the server contract and cutover gates pass.

## 3. Required delete lifecycle

A safe implementation needs more than enqueueing a delete and hiding a row.

### 3.1 Local intent

- Capture the authenticated account from the verified active session.
- Resolve the record's current acknowledged server revision and stable UUID.
- Create one immutable delete operation with a stable operation ID and exact expected revision.
- Persist the delete intent and a local tombstone before reporting that the deletion is safely queued.
- Hide the record from normal workspace views while the tombstone is active.
- Keep the original record snapshot available for explicit recovery/export; do not silently destroy it.

The operation must remain immutable across retries. A timeout is an unknown server outcome, not proof that deletion failed.

### 3.2 Server mutation

- Server derives ownership from the verified JWT/session, never from client-supplied `user_id` or `accountId`.
- Validate record type, UUID, operation ID, request hash and exact expected revision.
- In one server transaction, advance the record revision, mark it tombstoned, and write the idempotency receipt.
- Replaying the exact same operation ID and request returns the original receipt.
- Reusing the operation ID with different content is rejected.
- A stale upsert against a tombstone conflicts; it cannot recreate the row.
- Delete-versus-edit conflicts require explicit resolution. No automatic restore or recreate behavior.

### 3.3 Acknowledgement and local tombstone retention

**Do not remove the local tombstone merely because the outbox delete operation was acknowledged.**

A crash can occur between server acknowledgement and local workspace reconciliation. If the queue item is removed while an old local snapshot remains, a subsequent remote-first merge can append the stale local row and upload it again.

The tombstone therefore needs a separate lifecycle:
- `pending`: local delete intent is durable and awaiting delivery.
- `in-flight`: sender holds a lease; record remains hidden.
- `retry` / `blocked`: record remains hidden and unsynced state is visible to the owner.
- `server-confirmed`: exact server receipt confirms deletion and revision.
- `reconciled`: an authoritative server read confirms the tombstoned revision or absence under the documented API contract, and local stale snapshots have been removed/quarantined.
- `retired`: tombstone may be compacted only after the retry horizon, backup policy and stale-client guarantees are satisfied.

The tombstone must survive reloads and remain authoritative over stale local/remote collection snapshots until reconciliation is complete.

## 4. Atomicity and storage design decision

The current app workspace is stored in localStorage, while the outbox is in a separate IndexedDB database/store. These two writes cannot be treated as one atomic transaction.

Before app integration, choose and test one of these approaches:

1. **Preferred: IndexedDB workspace + outbox transaction.** Store account-scoped workspace records/tombstones and outbox operations in stores within the same database. Commit the local delete intent, tombstone and operation in one read/write transaction. Define a schema upgrade from the existing outbox version and test blocked upgrades, version changes, quota errors and interrupted transactions.
2. **Carefully specified write-ahead protocol.** Enqueue the immutable delete first, then persist local tombstone/hide state. On every startup and cloud load, rebuild the delete overlay from durable outbox and tombstone state before rendering or merging. This still requires a durable tombstone after the queue acknowledgement, so it must not depend on the outbox row alone.

Do not claim atomicity while localStorage and IndexedDB are independent. Do not acknowledge/retire a tombstone until the local stale-row resurrection window is closed.

## 5. Read, merge and upload rules

- Before rendering or merging a remote collection, load local tombstones for the authenticated account.
- Exclude tombstoned IDs from normal visible records and from full-collection upsert snapshots.
- A remote row with an older revision cannot clear a local tombstone.
- A same-ID remote row with a newer non-tombstoned revision is not automatically accepted; it is a restore/recreate conflict requiring explicit server-authorized policy.
- Missing from a collection is not itself a delete instruction.
- Never infer server deletion from local collection absence.
- Keep account partitions isolated; account B must never view, clear, replay or relabel account A's tombstones or operations.
- Preserve unsynced state through sign-out, reload, offline periods and network timeouts.

## 6. Required acceptance tests

### Local/browser tests
1. Delete while offline, reload, and confirm the item remains hidden with its durable delete intent.
2. Reconnect and confirm the exact same operation ID and expected revision are retried.
3. Lose the server response after server commit; replay returns the original receipt without a second revision increment.
4. Crash after server acknowledgement but before local reconciliation; reload must not resurrect the stale local row.
5. Fail local storage/tombstone persistence; do not report the deletion as safely queued.
6. Simulate quota exhaustion, transaction abort, browser restart and blocked database upgrade.
7. Load a stale remote snapshot while a tombstone is pending, in-flight, retrying, blocked and server-confirmed; none may silently restore the item.
8. Ensure full-collection sync excludes locally tombstoned rows.
9. Account A deletes offline, signs out, and account B signs in; B cannot see or dispatch A's delete.
10. Delete-versus-edit and restore/recreate attempts enter explicit conflict handling.
11. Verify tombstone retention and compaction boundaries against the maximum supported offline retry horizon.

### Disposable server tests
1. Exact-revision delete advances revision and writes tombstone + receipt atomically.
2. Duplicate concurrent delivery returns one immutable receipt.
3. Same operation ID with different request hash is rejected.
4. Stale delete and stale upsert conflict.
5. Tombstoned record cannot be resurrected by an old snapshot.
6. Cross-owner deletion is rejected using real authenticated JWT claims.
7. Retention/cleanup cannot remove receipts or tombstones while valid offline retries remain possible.
8. Exercise actual PostgREST routing, grants, RLS and JWT verification in a disposable Supabase environment.

## 7. Release gates

The existing outbox must remain disconnected until:
- the local workspace/tombstone atomicity model is implemented and tested;
- the server mutation/receipt/tombstone contract is implemented in a disposable Supabase environment;
- actual JWT, PostgREST, grants, RLS and default privileges are verified;
- every browser, edge, admin and automation writer is inventoried and follows one authoritative mutation path;
- migration/backfill and single-writer cutover/rollback are rehearsed;
- all deletion, conflict, account-isolation and crash-recovery tests pass on the exact PR head; and
- a human explicitly approves production migration/deployment.

**Current status:** The delete path is not recovery-safe. The outbox can store delete operations in isolation, but the app still performs direct deletes and has no durable local tombstone/reconciliation lifecycle. Keep PR #30 Draft and unmerged. No production Supabase changes, deployment or publication are authorized.


## 8. Isolated shared IndexedDB prototype (2026-12-05)

A first local-only prototype now exists in:

- `test-online/SEM-Studio-Online/sync-workspace-indexeddb.cjs`
- `teacher-assistant-mvp/sem-sync-workspace-indexeddb.test.cjs`

It uses one IndexedDB database and three object stores:

- `records`, keyed by account + record type + record ID.
- `tombstones`, keyed by the same identity.
- `operations`, keyed by account + operation ID.

The local delete path runs one read-write transaction across all three stores. It verifies the current local revision, removes the visible record, writes a durable tombstone, and writes an immutable delete operation. A retry with the same operation ID and identical delete scope is idempotent; reuse with changed revision/scope is rejected.

The prototype deliberately retains the tombstone after a validated delete receipt removes the pending delivery operation. Receipt validation requires the exact record scope, the next revision, `deleted: true`, an `applied` or `replayed` outcome, and a matching durable tombstone. Stale cloud snapshots are ignored for tombstoned records.

The cloud snapshot importer is intentionally conservative: it inserts only records not already present locally and never overwrites an existing local row. This avoids destroying a possible unsynced edit, but it is **not** a complete conflict-resolution strategy; it cannot yet distinguish clean local rows from dirty rows or safely accept legitimate remote updates to existing records. Base snapshots, dirty state, and revision-aware reconciliation remain required before app integration.

### Prototype limits and release gates

- This is isolated local persistence code, not connected to the live SEM app, Supabase, or any network sender.
- It does not yet implement migration from the existing localStorage workspace or upgrade from the existing outbox database.
- It does not define tombstone garbage collection, restore/recreate, or conflict resolution.
- It has not yet demonstrated quota exhaustion, forced transaction abort, browser crash, multi-tab upgrade contention, or full Chromium/Firefox/WebKit behavior.
- Account IDs partition local storage only; server-side authorization must still derive identity from the authenticated session.
- The acknowledgement method is a test seam for the future server receipt contract, not a real server endpoint.

The CI workflow now includes the new Node test file. The latest branch head is being checked; do not describe tests as passing until GitHub reports completion for the exact head SHA.


## 9. Cross-browser verification update (2026-12-06)

The isolated shared-workspace prototype now includes a read-only `readSnapshot(accountId)` spanning records, tombstones, and pending operations in one readonly IndexedDB transaction. A real-browser two-tab race test seeds 40 records, races deletes from one tab against a snapshot read in another, and checks that every record identity is represented as either visible or as a matching tombstone plus pending delete operation.

The complete Playwright workflow reported **81 passed (28.2s)** on commit `847f356e9c1c4f36bc49a4856c7581508f5df8bc`. The new race test passed in Chromium, Firefox, and WebKit. All five PR workflows passed on that exact commit.

This updates the earlier statement that cross-browser behavior had not yet been demonstrated. Only the scenarios actually covered by the current suite are verified. Quota exhaustion, forced transaction abort, abrupt browser/process termination, browser eviction, storage corruption recovery, and the full application migration path remain unverified. The prototype remains isolated and is not connected to the active localStorage app or live Supabase.
