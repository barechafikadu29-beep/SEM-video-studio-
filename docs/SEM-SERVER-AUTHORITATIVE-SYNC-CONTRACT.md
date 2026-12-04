# SEM Server-Authoritative Sync Contract (Review Draft)

**Status:** design contract only — not an executable migration  
**Branch:** `sem-server-sync-contract-review`  
**Scope:** SEM Studio Online's four existing user-scoped tables and the isolated sync decision/outbox prototypes.

## 1. Why this contract is needed

The existing prototype has local workspaces and remote records, but its current merge behavior is not a safe synchronization protocol. A client must never decide that its copy is newer merely because it was edited locally. The server must serialize writes, assign revisions, enforce account ownership, and retain deletion state so stale clients cannot resurrect deleted records.

The recovered applied migration is a historical baseline. Do not edit or replay it. This document describes a *new, separately reviewed* contract to be implemented only after the recovered migration is tested against a disposable database.

## 2. Non-negotiable invariants

1. **Server owns revision numbers.** A client may send an expected revision; it may not choose the next revision.
2. **Compare-and-swap is atomic.** A write succeeds only when the stored revision equals the caller's expected revision. The server increments it exactly once in the same transaction as the data change.
3. **Every record is owner-scoped.** The authenticated subject is derived from the server session (for Supabase, `auth.uid()`), never trusted from a client-supplied owner field.
4. **Conflict means preserve, not overwrite.** A stale write returns a conflict with enough safe metadata for the client to retain base/local/remote versions. It does not silently choose a winner.
5. **Deletes remain observable.** A deletion creates a revisioned tombstone (or equivalent soft-delete marker). It is included in sync reads until retention policy permits physical cleanup. A missing row alone is never interpreted as proof that a record was never present.
6. **Retries are idempotent.** Each logical client operation has a stable operation UUID. Replaying the same operation by the same account returns the original result; reusing its key with different content is rejected.
7. **Account changes isolate all state.** An operation queued for account A cannot be claimed, submitted, acknowledged, or exported while account B is active.
8. **No partial success.** The record mutation and its idempotency receipt commit or roll back together.
9. **Least privilege.** Browser clients cannot directly mutate revision, owner, tombstone, or receipt fields. RLS remains enabled; RPC authorization is explicit.
10. **Recoverability.** Backups, migration rollback strategy, retention and restore drills are defined before rollout.

## 3. Data contract to validate against the recovered schema

Before writing SQL, map each of the four actual tables and its primary key, owner column, current RLS policies, foreign keys, and client payload shape. Do not assume column names from this proposal.

For each syncable record, the target logical fields are:

| Logical field | Server rule |
|---|---|
| owner | Immutable authenticated user ID |
| id | Stable record identifier, unique within the owning account |
| sync_revision | Positive monotonic integer, assigned by server |
| updated_at | Server timestamp updated in the same transaction |
| deleted_at | Nullable server timestamp; non-null means tombstoned |
| payload | Existing application fields; validate allowed fields and size |

A per-record revision is preferable to a table-wide counter because unrelated teacher edits should not conflict. Use a uniqueness constraint on (owner, id) if that matches the current schema and data. Existing identifiers and ownership columns must be preserved; do not rename or recreate current tables as part of this work.

### Idempotency receipt

A dedicated receipt table should record at least: authenticated owner, operation UUID, target table/type, record ID, request fingerprint, outcome, resulting revision, and creation time. Enforce uniqueness on (owner, operation UUID). Store only the minimum response needed for safe replay; do not duplicate sensitive lesson content unnecessarily.

### Tombstone strategy

Prefer a soft-delete marker on the record if the existing table structure and RLS can support it safely. If hard-delete or foreign-key behavior makes that unsafe, use a dedicated tombstone table keyed by owner + logical table + record ID, with a server-assigned deletion revision and timestamp. Choose one strategy after examining the actual schema; do not implement both casually.

Tombstones must appear in incremental sync results. Physical cleanup is a separate scheduled maintenance operation and may occur only after a documented retention window, backup coverage, and a defined maximum offline-client horizon. If a client returns after the horizon, it must perform a full reconciliation rather than replaying unbounded stale operations.

## 4. RPC behavior

Implement explicit, table-specific RPC entry points (or a strictly allowlisted internal dispatcher) rather than interpolating arbitrary client-supplied table names into SQL.

### Upsert

Input: operation UUID, record ID, expected revision, and validated payload.

Within one database transaction:

1. Derive owner from the authenticated session; reject unauthenticated calls.
2. Validate operation UUID, record ID, payload schema, field allowlist, and size limits.
3. Look up the receipt for (owner, operation UUID). If found with the same request fingerprint, return its recorded result. If the fingerprint differs, reject key reuse.
4. Lock the owner's target record (or use a conditional update/insert) and compare its current revision with expected revision. New records use expected revision 0 only when no record or tombstone exists for that owner and ID.
5. On mismatch, return a structured conflict; do not mutate the record or write a success receipt.
6. On match, apply the allowed fields, assign revision = expected revision + 1, and set updated_at using server time.
7. Insert the idempotency receipt and return the new server revision.

The implementation must handle concurrent first inserts without a race, using a unique constraint and retry-safe conflict path.

### Delete

Use the same idempotency and compare-and-swap checks. A successful delete sets deleted_at and increments sync_revision atomically (or creates the corresponding tombstone). Repeating the same operation UUID returns the original success. A different stale delete conflicts. A delete for a record already tombstoned must return a deterministic result without reviving or double-incrementing it.

### Read / incremental sync

Return owner-scoped records and tombstones after a cursor/revision, with a stable pagination strategy. A page cursor must not skip changes committed while the client is paging. If a consistent snapshot cannot be guaranteed, use a server-issued high-water mark and require the client to repeat from that mark. Never expose another account's records, receipts, or tombstones.

## 5. RLS and privilege checklist

- Keep RLS enabled on all application and sync-support tables.
- Owner policies must compare the stored owner with the authenticated session subject.
- Revoke direct browser-role writes to server-managed fields and support tables.
- Grant execution only to intended roles; RPCs must validate the authenticated subject internally.
- If using SECURITY DEFINER, pin a safe search_path, schema-qualify referenced objects, validate every input, and avoid dynamic SQL unless strictly allowlisted.
- Ensure views and helper functions do not bypass owner isolation.
- Test anon, authenticated user A, authenticated user B, and service role separately.
- Verify A cannot read, mutate, claim, replay, or infer B's records or operation receipts.

## 6. Client outbox protocol

The existing outbox helper is an in-memory decision core, not durable storage. The browser integration must add:

- IndexedDB persistence (not localStorage for a growing queue), with a schema version and atomic transactions.
- A base snapshot for each pending record, the user's local edit, and the expected server revision.
- A stable operation UUID persisted before the first network attempt.
- Account ID binding on every queued operation and a strict active-account check before send and before applying a response.
- Single-flight claiming per account; expired in-flight leases can return to retry after a bounded timeout.
- Exponential backoff with jitter for transient network/server failures; permanent validation/authorization failures become blocked and visible to the user.
- Acknowledgement only when response owner, record ID, operation UUID, and new revision all match.
- Conflict UI that preserves all versions and lets the teacher review; no silent last-write-wins.
- Sign-out/account-switch behavior that pauses the previous account's queue and never sends it under the next account.

Browser storage is not encrypted and is not a secure boundary on a shared operating-system profile. Do not put credentials or private tutor/student documents in the outbox.

## 7. Test matrix before any app integration

Use a disposable Supabase project or local Supabase stack with synthetic data only.

| Scenario | Required result |
|---|---|
| Create at expected revision 0 | One row at revision 1 |
| Two concurrent creates with same owner/id | One succeeds; other receives deterministic conflict |
| Update at current revision | Revision increments once |
| Update with stale revision | Conflict; no data change |
| Two concurrent updates | At most one succeeds for a given expected revision |
| Same operation UUID + same payload | Original result replayed; no second revision |
| Same operation UUID + different payload | Rejected |
| Delete at current revision | Tombstone at next revision |
| Stale client after delete | Conflict; cannot recreate record |
| Incremental read after deletion | Tombstone is returned |
| User A accesses user B's ID | No read/write or existence leak |
| Anonymous RPC call | Rejected |
| Lost response then retry | One committed mutation, same result |
| Account switch while request in flight | Response cannot alter the new account's local workspace |
| Tombstone retention boundary | Full reconciliation required; no resurrection |
| Backup restore | Records, revisions, receipts and tombstones remain coherent |

Add SQL tests for constraints and RLS, RPC integration tests for concurrency/idempotency, and browser tests for IndexedDB/account switching. Unit tests of pure JavaScript helpers alone are not sufficient.

## 8. Migration and rollout sequence

1. Verify the recovered migration byte-for-byte against the recorded applied SQL and run it only in a disposable empty database to reproduce the baseline.
2. Capture schema, constraints, policies, indexes and synthetic fixture behavior before changes.
3. Write a *new* additive migration with explicit rollback/forward-recovery notes. Do not change the historical migration.
4. Test migration up/down or documented forward recovery, RLS matrix, RPC concurrency, idempotency, deletion, and pagination.
5. Deploy schema/RPC behind a disabled feature flag; do not switch the existing browser client yet.
6. Run shadow comparisons on synthetic/staging data and measure conflicts/retries.
7. Integrate durable IndexedDB outbox and conflict UI behind the flag.
8. Pilot with a test account, backup/restore, and account-switch verification.
9. Enable gradually only after review and explicit deployment approval.

## 9. Explicit non-goals and safety boundary

This document does not create or apply SQL, change Supabase settings, enable leaked-password protection, alter RLS, access row contents, integrate the prototype, or deploy anything. No production database changes are authorized by this design note.

**Open implementation decisions:** actual owner/key column mapping; whether all four tables support soft deletion; current client record schemas; pagination high-water-mark design; tombstone retention period; receipt retention; and local Supabase test availability. Resolve these from the recovered migration and disposable tests before writing the migration.
