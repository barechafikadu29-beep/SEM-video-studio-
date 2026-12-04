# SEM Studio Sync Schema Mapping — Verified Baseline

**Status:** schema mapping and implementation decision record; no SQL changes.  
**Source:** recovered migration `20261130084254_create_sem_studio_core_tables.sql` and read-only Supabase baseline dated 2026-12-04.

## Verified table structure

| Table | Primary key | Owner | Fields | Timestamp |
|---|---|---|---|---|
| `sem_scripts` | `id uuid` | `user_id uuid` | title, category, language, format, script_text, status | created_at, updated_at |
| `sem_content_plans` | `id uuid` | `user_id uuid` | title, platform, language, planned_date, status, notes | created_at |
| `sem_media_assets` | `id uuid` | `user_id uuid` | title, media_type, language, file_url, notes | created_at |
| `sem_approval_items` | `id uuid` | `user_id uuid` | title, content_type, language, status, scheduled_for, notes | created_at |

All four IDs are UUID primary keys. Each user_id references auth.users(id) with ON DELETE CASCADE. RLS is enabled on all four, with authenticated-user policies checking auth.uid() = user_id for USING and WITH CHECK. The read-only baseline found no triggers.

## Sync implications

1. Only scripts has updated_at; it is not server-authoritative because no trigger exists.
2. Plans, media and approvals have no updated_at. created_at cannot represent edits.
3. None of the four tables has a revision field or deletion marker.
4. Current RLS is per-user isolation, not the future SEM school/workspace membership model.
5. All rows cascade-delete with their Auth user. Receipt/tombstone lifecycle must explicitly account for account deletion.

## Recommended additive target (not yet an executable migration)

- Add server-managed `sync_revision bigint NOT NULL DEFAULT 1` to each table, backfilling existing rows to revision 1 without changing IDs, owners or content.
- Add `updated_at` to all four tables and a tested server-side trigger. Increment revision exactly once for each accepted mutation. Do not use timestamps as concurrency tokens.
- Add nullable `deleted_at timestamptz` and prohibit browser hard deletes. A table-specific owner-scoped delete RPC checks expected revision, marks the row deleted and increments revision atomically. Sync reads include tombstones; normal UI lists filter them.
- Add a private-schema idempotency receipt table keyed uniquely by (owner_id, operation_id), with operation fingerprint, target type, record ID, outcome and resulting revision. Avoid copying full content into receipts.
- Use explicit table-specific RPCs or a strict allowlisted dispatcher; never interpolate arbitrary client-supplied table names into SQL.
- Derive owner from auth.uid(), validate payload allowlists and constraints, compare expected revision atomically, and commit record mutation plus receipt in one transaction.
- Keep RLS enabled. Browser roles must not write owner, revision, updated_at, deleted_at or receipt fields directly. Carefully harden SECURITY DEFINER search_path and schema qualification if such functions are used.
- Do not change broad default grants based only on catalog metadata; test actual Data API behavior first.

## Required validation before migration

1. Recreate the historical migration in a disposable empty Supabase/Postgres database and compare schema, constraints, indexes and RLS with the baseline.
2. Capture a fresh schema-only snapshot and reconcile any drift.
3. Write a new additive migration; never edit or replay the historical migration on the live project.
4. Test revision backfill, two-user RLS, forged server fields, stale writes, concurrent writes, duplicate retries, operation-key reuse, tombstone reads, stale resurrection prevention, pagination, and Auth-user deletion.
5. Test backup/restore with revisions and tombstones.
6. Integrate the IndexedDB outbox only after RPC and database tests pass.

## Test matrix

| Case | Expected result |
|---|---|
| Create with expected revision 0 | One row at revision 1 |
| Update at current revision | Revision increments once |
| Stale update | Conflict; row unchanged |
| Concurrent updates with same expected revision | At most one succeeds |
| Same operation UUID and fingerprint | Original result replayed; no second mutation |
| Same operation UUID, different fingerprint | Rejected |
| Delete at current revision | Tombstone at next revision |
| Stale upsert after delete | Conflict; no resurrection |
| Incremental sync | Includes tombstones |
| User A accesses user B row | No read/write or existence leak |
| Account deletion | Defined, tested cascade/receipt retention behavior |
| Interrupted pagination | No skipped committed changes |

## Safety boundary

This is a schema mapping and design proposal only. No SQL, database, policy, trigger, function, grant, setting or production record was changed. The recovered migration has no recorded rollback SQL; preserve it unchanged. The current outbox/conflict helpers remain isolated JavaScript prototypes. Do not integrate until disposable database and RPC tests are complete.
