# SEM per-record change tracking and conflict-resolution design

**Status:** Design proposal only — not implemented or connected to the application  
**Date:** 2026-12-04  
**Scope:** Current SEM Studio browser workspace and the proposed IndexedDB outbox  
**Safety:** No production Supabase changes, data migration, deployment, or writer cutover is authorized by this document.

## 1. Why this design is required

The current application uses collection snapshots and a remote-first merge by record ID. A local edit that fails to upload can therefore be replaced by an older cloud row on the next load. The current cloud schema has no demonstrated revision baseline or durable tombstone. A session fence prevents stale-account work from crossing an account transition, but it does not resolve concurrent edits to the same record.

The outbox adapter is not yet integrated. It must not be treated as a conflict-resolution system by itself: durable delivery, server-side compare-and-swap, tombstones, and a user-visible resolution policy are all required.

## 2. Required per-record state

For each allowlisted record, retain the following logical state in the local workspace/outbox:

- `accountId`: local partition only; never authorization evidence.
- `recordType` and `recordId`: stable allowlisted table/type and UUID.
- `baseRevision`: server revision from which the local edit was made; null only for a never-synced create under an explicitly defined create rule.
- `baseSnapshot`: last acknowledged server representation, or a rigorously defined hash/reference if storing full snapshots is not appropriate.
- `localSnapshot`: current user-authored representation.
- `dirtyFields` or an immutable full-snapshot operation: explicit local changes, not inferred from absence in a collection.
- `operationId`: stable UUID for one immutable logical operation, reused on retry.
- `state`: clean, pending, in-flight, conflict, blocked, or tombstoned.
- `updatedAt`: diagnostic/local ordering only; not a concurrency authority.

Never use client wall-clock timestamps as a substitute for server revisions.

## 3. Mutation and delivery lifecycle

1. A user edit is committed to the local workspace and a durable outbox operation in one IndexedDB transaction.
2. The operation captures an immutable payload and the exact `baseRevision`.
3. The sender claims the operation using the existing fenced lease mechanism.
4. The server derives the owner from the authenticated principal, validates the allowlisted record type, checks the expected revision, and atomically records the idempotency receipt with the mutation.
5. A successful acknowledgement is accepted only when operation ID, account/record identity, outcome, revision, and delete flag match the immutable operation.
6. Local base snapshot/revision advances only after the exact acknowledgement is committed locally.
7. A network timeout is an unknown outcome, not a failed mutation. Retry the exact same operation ID and immutable request; server receipt replay returns the original result.
8. A revision conflict is not blindly retried with a newer revision. It enters conflict resolution.

A later operation for the same record must not overtake an earlier unresolved operation. Existing per-record outbox serialization should remain in force.

## 4. Conflict detection and resolution

Given base snapshot B, local snapshot L, and latest server snapshot R:

- If only local changed from B, preserve L and offer an update against the latest server revision only after policy-approved rebase.
- If only remote changed from B, accept R only if there is no pending local operation; otherwise preserve the local pending state and reconcile explicitly.
- If both changed, compare field-level changes where schema semantics permit:
  - disjoint field changes may be proposed for a merged candidate;
  - same-field changes, delete-vs-edit, and non-mergeable structured fields require a user-visible conflict.
- Never silently choose local-wins, remote-wins, latest timestamp, or collection order.
- A merged candidate is a new reviewed local state and a new immutable operation with the current server revision as its base. Do not mutate the original operation payload or rewrite its expected revision.
- Keep the base, local, and remote versions available for review until resolution is acknowledged.

For fields with coupled meaning (for example script body plus language/format, or media URL plus media type), treat the group as one semantic unit unless a domain-specific merge rule is tested.

### Isolated classifier guardrails and limits

The current pure classifier prototype has deliberately narrow semantics:

- Its built-in immutable identity set is `id`, `user_id`, `accountId`, `account_id`, `recordId`, `record_id`, `recordType`, and `record_type`. A caller may add identity fields but cannot remove these protections by supplying an empty or narrower policy.
- Nested objects and arrays are compared as whole field values. The classifier does not recursively merge structured values; concurrent divergent edits to the same structured field remain conflicts.
- Identical concurrent edits to the same field converge as one value, while any proposed candidate still requires human approval.
- This helper does not model operation-level deletion, tombstones, or delete-versus-edit conflicts. Those must be detected by the sync/conflict orchestration layer before a candidate can be accepted. Do not infer delete safety from this field-level classifier.

These are prototype guarantees verified by isolated Node tests only. They do not establish app integration or production sync safety.

## 5. Deletes and tombstones

- Delete is a first-class immutable operation, not an inference from a missing collection row.
- Persist a local tombstone and delete operation before presenting the delete as safely queued.
- Server delete uses exact expected revision and advances the revision while retaining a tombstone.
- A stale upsert against a tombstone must conflict; it must never resurrect the record.
- Replaying the same delete operation ID/request returns its original receipt.
- A restore, if ever supported, is a separate explicit operation with its own authorization and revision rules.
- Tombstone/receipt retention must exceed the maximum supported offline retry horizon and be included in capacity/cleanup planning.

## 6. Full-snapshot versus patch semantics

The current app mapper generally sends complete row objects, but imported legacy/backup data may be incomplete. Before endpoint integration:

- Validate every imported record against the exact table contract.
- Normalize every required/defaulted/nullable field explicitly.
- Decide whether the endpoint accepts complete snapshots or field-presence-aware patches; do not mix the two.
- For snapshot semantics, prove a single-field UI edit sends all unrelated fields unchanged.
- For patch semantics, distinguish omitted fields from explicit null and default values.
- Keep server-managed fields such as ownership, creation timestamps, and revision out of client authority.

## 7. Test matrix required before integration

### Browser/local tests
- Same-ID local edit + failed upsert + reload preserves the local pending edit.
- Same-ID local edit + remote concurrent edit produces a conflict, not silent overwrite.
- Disjoint field edits produce a proposed merge only where a tested field policy exists.
- Same-field edits require explicit resolution.
- Delete while offline survives reload and reconnects as a tombstone operation.
- Delete replay after lost response returns the original receipt.
- Stale upsert cannot resurrect a deleted row.
- A later same-record operation cannot pass a blocked earlier operation.
- Account switch while operations are queued/in-flight preserves strict account isolation.
- Backup import with missing, null, malformed, or unknown fields is rejected or safely quarantined without destructive defaults.

### Disposable server-contract tests
- Revision compare-and-swap for create/update/delete.
- Owner isolation using authenticated JWT claims, not supplied user IDs.
- Atomic idempotency receipt + mutation under concurrent duplicate delivery.
- Request-hash mismatch for reused operation ID is rejected.
- Stale write and stale delete conflict.
- Tombstone anti-resurrection and delete replay.
- RLS/privilege behavior under actual PostgREST roles and JWT context.
- Receipt/tombstone retention and cleanup boundary.

### End-to-end acceptance
- Run the complete browser and disposable PostgreSQL suites on the exact PR head.
- Verify all app writers and any edge/admin/automation writers use one authoritative operation path.
- Prove a rollback plan that does not re-enable two concurrent writers.
- Complete a disposable Supabase migration/backfill rehearsal with representative data and real PostgREST/JWT behavior.

## 8. Cutover rules

The outbox must remain disconnected until all of the following are true:

1. The server contract is implemented and tested in a disposable Supabase environment.
2. The actual schema, RLS, grants, default privileges, JWT claims, and PostgREST behavior are verified.
3. All direct writers and deletes are inventoried and migrated to the same authoritative operation endpoint.
4. Legacy imports are validated and normalized.
5. Conflict and delete tests pass across reload, offline/online transitions, duplicate delivery, and account changes.
6. A single-writer cutover and rollback plan is reviewed.
7. A human explicitly approves production migration/deployment.

Until then, the current direct snapshot sync remains the active prototype path and must not be represented as conflict-safe. Keep PR #30 Draft and unmerged.
