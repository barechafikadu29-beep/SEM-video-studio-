# SEM Studio Sync Conflict and Recovery Plan

**Document version:** 0.1  
**Status:** Engineering review and proposal — not implemented  
**Reviewed baseline:** `sem-development`, 2026-12-04  
**Application:** `test-online/SEM-Studio-Online/index.html`  
**Related documents:** `SEM-PROTOTYPE-REVIEW.md`, `SEM-MASTER-ARCHITECTURE.md`

## 1. Executive finding

The current prototype has account-scoped local storage, cloud loading, local/cloud merge-by-ID and cloud upserts. It no longer deletes all cloud tables during backup import. Those are useful safeguards, but they do not yet provide conflict-safe offline synchronization or a complete recovery model.

**Verified data-loss risk:** when a local record and a cloud record have the same ID, `loadCloud()` places the remote record into a map first and only adds local records whose IDs are not already present. The remote version therefore wins without comparing edit timestamps or revisions. If a user edits a record offline, that local edit may be replaced by an older cloud version on the next login/load.

The current code maps `updated_at` for script upserts, but the reviewed `sem_content_plans` and `sem_media_assets` schemas do not list an `updated_at` column. The client also does not use a common revision/conflict field across all three record types. Do not assume the current merge is safe for concurrent or offline editing.

This plan proposes a staged correction. It does not change code, database schema, data or production behavior.

## 2. Current observed behavior

| Area | Current behavior | Consequence |
|---|---|---|
| Local persistence | Records are saved under a user-specific browser storage key after sign-in | Helps isolate accounts on one browser |
| Cloud loading | Reads scripts, plans and media allowed by Supabase RLS | Cloud access is subject to current table policies |
| Duplicate IDs | Remote record is inserted first; local duplicate is ignored | Offline local edits can be lost |
| Cloud writes | Current local records are upserted to three tables | No explicit per-record conflict negotiation |
| Script timestamps | Script upsert sends `updated_at`; local merge does not compare it | Timestamp does not currently protect offline edits |
| Plan/media timestamps | Reviewed schema lists `created_at`, not `updated_at` | No shared modification-order field |
| Backup import | Validates top-level arrays and object-shaped rows, then merges by ID | No explicit versioned, bounded, field-by-field schema validation |
| Deletion | A plan has a direct cloud delete path; there is no shared tombstone protocol | Deleted records can reappear from another device or stale local copy |
| Retry | Sync errors set a status message; there is no durable per-record outbox | A partial multi-table sync may need manual inspection/retry |
| Restore | JSON backup can be exported/imported | No documented tested restore drill or integrity report |

## 3. Target behavior

The future sync engine should guarantee:

1. **No silent overwrite.** If local and cloud versions both changed since their last common revision, preserve both until a deterministic, explainable resolution is made.
2. **No destructive merge.** Import and synchronization must never clear a whole table to make two copies match.
3. **Idempotent retry.** Repeating a queued operation must not create duplicate records or apply a destructive action twice.
4. **Per-record ownership.** Every cloud mutation must be scoped to the authenticated owner/workspace and re-authorized by Supabase.
5. **Visible sync state.** Each record should expose local-only, pending, synced, conflict or error state; a generic global “Cloud synced” message must not hide partial failures.
6. **Recoverable deletion.** Deletion must be represented explicitly and synchronized as a tombstone before eventual retention-based purge.
7. **Auditable recovery.** A user can export a recovery bundle and understand which records were restored, skipped, conflicted or rejected.
8. **Account isolation.** Local queues, conflict copies and backups must never cross authenticated user/workspace boundaries.

## 4. Proposed record metadata

After schema and migration review, consider a common metadata envelope for all synced record types:

- `id`: stable UUID generated once and retained across devices.
- `owner_user_id` or `workspace_id`: authoritative owner scope; never trusted from a backup without server-side authorization.
- `created_at`: server timestamp for initial creation.
- `updated_at`: server timestamp for the latest accepted revision.
- `client_updated_at`: client-reported edit time for diagnostics only, not a trusted security or ordering authority.
- `revision`: monotonically increasing server revision or equivalent concurrency token.
- `deleted_at`: nullable tombstone timestamp.
- `schema_version`: version of the record/backup contract where needed.

The server should be authoritative for revision advancement and accepted update time. Do not rely on device clocks alone; device time can be wrong, changed or manipulated.

A migration must be additive, backed up and tested on a non-production copy. Do not add these columns until the existing Supabase schema, policies, triggers, indexes, constraints and backup/restore process have been inspected.

## 5. Conflict handling

For each record, the client should retain the last acknowledged server revision and a local pending revision.

- If the server revision is unchanged from the client's base revision, submit the local change with an expected revision.
- If the server revision has advanced, do not blindly overwrite. Fetch the latest server version and compare the changed fields.
- If edits are on disjoint fields and the merge is unambiguous, a documented field-level merge may be offered.
- If both sides changed the same field or the merge is uncertain, retain both versions and ask the user to choose or manually reconcile.
- Record the resolution, chosen version and actor in an audit event where the data class requires it.
- Never use “latest device timestamp wins” as the only conflict rule.

The first safe release may use a simpler policy: detect conflict, preserve both versions and require explicit user resolution. Correctness is more important than automatic merge convenience.

## 6. Durable sync queue and retry

A future outbox should store operations locally per authenticated account/workspace:

- operation ID and idempotency key
- record type and record ID
- operation type (create/update/delete)
- expected server revision
- schema version
- queued timestamp
- retry count and last error category
- status (pending, sending, blocked, conflict, complete)

Requirements:

- Persist the queue before attempting network transmission.
- Process operations in a stable, bounded order.
- Re-check the current authenticated identity and authorization before sending.
- Use bounded exponential backoff with jitter for transient failures.
- Do not retry permanent validation, authorization or schema errors indefinitely.
- Keep failed operations available for inspection and recovery.
- On account switch or sign-out, do not execute another user's queued operations.
- Avoid storing secrets or session tokens in the outbox.

## 7. Deletion and retention

A record disappearing from one local array is not enough to delete it everywhere.

- Represent delete as a tombstone carrying record ID, owner scope, deletion time and expected revision.
- Propagate the tombstone to every authorized device.
- Prevent stale devices from resurrecting a tombstoned record.
- Provide a short, documented restore window where policy permits.
- Purge only after the retention period and any legal hold requirements are satisfied.
- Keep audit metadata without retaining unnecessary personal content.
- Define separate rules for scripts, media metadata, school records and child-sensitive data.

The current plan-removal path should be reviewed before expanding deletion to scripts or media. Do not add bulk delete behavior as part of this proposal.

## 8. Backup import/export hardening

Before enabling backups for larger workspaces:

1. Add a documented backup format identifier and schema version.
2. Set an explicit maximum file size and maximum record count per collection.
3. Validate every record's allowed fields, data types, required fields, string lengths, status values and identifier format.
4. Reject unsupported future versions with a clear message; do not guess how to interpret them.
5. Normalize imported data into a new object containing only allowed fields; do not spread arbitrary backup properties into live records.
6. Validate duplicate IDs and conflicting records before writing anything.
7. Present an import preview with counts for new, matching, conflicting and invalid records.
8. Require confirmation before applying the merge.
9. Keep a recovery copy of the current local workspace before import.
10. Report local save and cloud sync outcomes separately.
11. Never treat a successful local import as proof that cloud sync succeeded.
12. Test malformed, truncated, oversized, duplicate-ID, unknown-field, unsupported-version and partial-sync cases.

The current import's top-level array/object checks are a useful start, but they are not a complete backup schema validator.

## 9. Required test matrix

Use disposable accounts and a non-production Supabase project. Preserve production data.

### Offline and conflict tests
- Create a record offline, reconnect and confirm exactly one cloud record appears.
- Edit an existing record offline while another device edits the same record.
- Edit disjoint fields on two devices and verify the documented merge behavior.
- Edit the same field on two devices and verify that both versions are preserved for resolution.
- Reopen a stale device after a record was deleted elsewhere and verify that it cannot resurrect the record.
- Retry a timed-out operation and confirm idempotency.

### Partial failure tests
- Force one table upsert to fail while the other two succeed.
- Confirm successful operations are not duplicated on retry.
- Confirm the UI reports which collection or record remains pending.
- Test network loss during an upload/import and during a token refresh.
- Confirm a permanent authorization error is surfaced rather than retried indefinitely.

### Backup and recovery tests
- Export, clear a disposable local workspace and restore the backup.
- Import a backup containing a mix of new, matching, conflicting and invalid records.
- Test oversized files and excessive row counts before JSON parsing or persistence.
- Test malformed records, invalid IDs, unknown properties and unsupported schema versions.
- Verify that import never deletes unrelated cloud rows.
- Perform a documented database backup restore drill before any production schema migration.

### Account and workspace isolation tests
- Sign in as User A, create pending offline operations, sign out and sign in as User B.
- Confirm User B cannot see User A's local records, backup state, conflicts or outbox.
- Attempt cross-user record IDs and workspace IDs through direct API calls.
- Revoke a user's membership and confirm pending operations are denied.

## 10. Phased implementation

**Phase 0 — Preserve and observe**
- Keep current tables and records unchanged.
- Add a reproducible test harness around the current merge behavior.
- Demonstrate the remote-wins offline-edit failure using disposable data.
- Record current schema, policies, indexes and triggers.

**Phase 1 — Safe client contract**
- Version backup format.
- Validate and normalize imports.
- Add per-record sync status and explicit conflict reporting.
- Preserve local and remote conflict copies; no automatic winner.

**Phase 2 — Database concurrency**
- Design additive timestamp/revision/tombstone columns and server-side update rules.
- Review RLS and ownership policies.
- Migrate a disposable environment and test two-device conflicts, deletes and rollback.

**Phase 3 — Durable outbox**
- Persist idempotent operations.
- Add bounded retry, partial-failure reporting and account-switch isolation.
- Run offline and recovery tests across browsers and devices.

**Phase 4 — Controlled pilot**
- Pilot with internal test accounts and non-sensitive sample records.
- Monitor conflict rate, retry rate, recovery success and data integrity.
- Expand only after security, accessibility and operational review.

## 11. Release gates

Do not call sync production-ready until:

- No silent data overwrite is possible in tested concurrent-edit cases.
- No stale device can resurrect a tombstoned record.
- Partial failures are visible and recoverable.
- Backups can be restored in a documented drill.
- Two-account and two-workspace isolation tests pass.
- RLS and backend authorization tests pass for every affected table.
- Schema migration and rollback are tested on a disposable copy.
- Accessibility and low-bandwidth behavior are reviewed.
- A human owner approves the pilot release.

## 12. Current implementation status

- The prototype currently has account-scoped local storage, three-table cloud upserts, cloud loading and merge-by-ID.
- The prototype review observed owner-scoped RLS on four tables, but did not constitute a full security audit.
- The remote-first merge behavior described in Section 1 is present in the reviewed source.
- This document is a proposal only. No sync engine, outbox, revision column, tombstone, migration, import validator or conflict UI has been implemented by adding this file.
- Do not merge or deploy a schema change until the existing data is backed up, the schema and policies are inspected, and the migration/rollback has passed non-production tests.
