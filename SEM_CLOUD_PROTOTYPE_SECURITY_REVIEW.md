# SEM Studio Online Prototype — Security and Readiness Review

**Review date:** 2026-12-06  
**Reviewed artifact:** `SEM-Studio-Online.zip` from the repository's `main` branch  
**Scope:** Static review of the complete ZIP inventory, its README and the bundled `index.html`. No live Supabase project, database, Auth configuration, RLS policy, secret, user account or production data was accessed.

## Executive assessment

**Do not deploy this prototype for real school, teacher or learner data yet.** The application demonstrates a useful early interface and a Supabase-backed sync concept, but its current browser-local data lifecycle creates a cross-account data-isolation risk. Its backup import can delete existing cloud data before the incoming backup is fully validated. Database authorization and row-level security are not included in the archive and were not independently verified.

The README's statement that records are private to an account is therefore not established by the reviewed package alone.

## Verified archive inventory

- `README.txt` — 1,459 extracted text characters; setup and feature limitations.
- `index.html` — 26,516 extracted text characters; single-page application with sign-up/sign-in, dashboard, content planner, script editor, media register, approval status, backup import/export and Supabase client calls.

The ZIP contains no schema migration, SQL policy definitions, automated tests, deployment workflow, server-side API, video renderer, AI provider integration or social publishing integration.

## Findings

### Critical — Browser-local data can cross account boundaries

The application initializes a shared browser `localStorage` key (`semStudioV1`) before authentication. When a signed-in account has no cloud rows, `loadCloud()` calls `syncCurrentData()`, which uploads the already-loaded browser data to that account.

Consequently, on a shared browser, data left by a previous account can be uploaded into a different account if the second account's cloud workspace is empty. Signing out does not clear or partition the in-memory and localStorage workspace. This is a cross-account confidentiality and data-integrity risk.

**Required fix:** Keep pre-authentication data quarantined. Partition local caches by authenticated user ID, clear account-scoped in-memory state on sign-out/account change, and never automatically adopt or upload unowned browser data into an account. Provide an explicit, reviewed import/migration step with a clear source account and destination account.

### Critical — Cloud backup import deletes remote rows before full validation

The import flow checks only that the top-level `episodes`, `plans` and `media` values are arrays. If a user is signed in, it then deletes all rows for that user from three cloud tables before validating every imported record and before the replacement data has been safely persisted.

A malformed or incompatible backup, a later table-delete failure, or a subsequent sync failure can leave the account with missing or partially replaced records. The operation is not transactional and has no rollback/restore guard.

**Required fix:** Validate the complete backup against a strict versioned schema and size/record limits first; show a preview; create a recoverable snapshot; stage and verify the replacement; use a server-side transaction/RPC for atomic replacement or a safe versioned import protocol; only then switch the active workspace. Never delete the current cloud workspace before validation and recoverability are established.

### Critical — Supabase authorization and RLS are unverified

The browser uses a Supabase project URL and a publishable key. A publishable key is designed to be present in a client application and is not, by itself, a service-role secret. However, the package contains no SQL migrations, grants, or row-level security policies proving that users can only read, insert, update and delete rows belonging to their own authenticated user ID.

Client-supplied `user_id` fields are not an authorization boundary. Every table and operation must be protected by server-enforced policies tied to `auth.uid()`, with least-privilege grants.

**Required fix:** Inspect the actual Supabase schema, grants, RLS policies and Auth settings in a read-only review; create versioned migrations and tests for cross-user SELECT/INSERT/UPDATE/DELETE denial; test anonymous and authenticated behavior. Do not put a service-role key in the browser.

### High — Deletion and synchronization are inconsistent

The sync routine upserts current records but does not reconcile remote deletions for episodes or media. The UI has no complete delete lifecycle for these record types. A local removal or future delete feature could therefore be undone or leave stale cloud records. The content-plan remove path separately calls a cloud delete, creating inconsistent behavior across resource types.

**Required fix:** Define a consistent, account-scoped deletion contract (including tombstones or explicit remote deletes), conflict handling and restore semantics for every resource type. Test offline delete, retry, sign-out and cross-device reconciliation.

### High — Sync requests can be dropped during an active sync

The `syncBusy` guard returns immediately when a sync is already running. A second save occurring during that window can update localStorage but skip its cloud sync, and there is no guaranteed queued follow-up sync after the first request finishes.

**Required fix:** Replace the boolean early-return with a serialized/coalescing queue or dirty-generation loop that guarantees the newest local generation is eventually synchronized. Add tests for rapid consecutive saves and network failures.

### High — Approval status is not a real review or authorization workflow

Any signed-in user with access to the page can change a script status to `Approved`. There are no role checks, reviewer identity, approval event history, immutable audit trail or separation between author and approver. The interface itself correctly says approval is a review status only, but the label can still be misunderstood.

**Required fix:** Rename the current action to a non-authoritative status such as “Marked ready” until a role-based workflow exists. A real approval feature needs server-enforced reviewer roles, explicit review events, timestamps, audit history and a policy preventing authors from approving their own work where required.

### Medium — External JavaScript dependency is not version-pinned

The Supabase client is loaded from jsDelivr using the floating `@2` major-version URL, without a pinned release or Subresource Integrity. This reduces reproducibility and leaves runtime behavior dependent on an external mutable asset.

**Required fix:** Pin a tested exact package version, use a controlled dependency/update process and add integrity controls where appropriate.

### Medium — README overstates account privacy unless backend controls are verified

The README describes records as private to the account. That property depends on correct schema, grants and RLS, none of which are included in the ZIP or confirmed by this static review. Treat account isolation as an unverified assumption until tested against the live project in a read-only security review.

## Accurate feature boundary

The package does provide:
- Sign-up/sign-in UI through Supabase Auth.
- Browser interface for episodes, a content calendar, media references and status labels.
- Client-side backup export/import.
- Client-side Supabase table reads and upserts for scripts, content plans and media records.

The package does **not** provide:
- Verified multi-tenant isolation or production-ready authorization.
- Verified backup recovery or transactional restore.
- Actual video-file upload/storage.
- AI script generation or translation.
- Video/audio rendering.
- Automatic publishing to TikTok, YouTube, Facebook or Instagram.
- A role-secured approval workflow.

## Recommended remediation sequence

1. Keep this package isolated from production and do not use real student, teacher or school-sensitive records.
2. Fix account-boundary handling before any multi-account testing with real data.
3. Replace destructive import with strict validation, preview, snapshot and atomic restore.
4. Review actual Supabase schema, grants, RLS and Auth settings read-only; then write isolated tests for cross-user access denial.
5. Implement consistent deletion, conflict resolution and queued sync semantics.
6. Add role-based review and auditable approval events only after identity and authorization are established.
7. Pin dependencies and add browser-level regression tests.
8. Reassess with synthetic test accounts and synthetic data before any controlled pilot.

## Non-actions and limitations

- No live Supabase project was queried or modified.
- No credentials, service-role keys or private records were accessed.
- No production settings, data, permissions or tables were changed.
- No ZIP contents were changed.
- No deployment, publication or merge was performed.

This is a static package review, not a penetration test, formal security audit or confirmation of the live Supabase configuration.


## Existing mitigation work found during branch reconciliation

The repository already has open draft work that addresses parts of the findings. These branches are not merged into `main`, and they do not change the root ZIP:

- PR #22 (`sem-legacy-workspace-import-consent`) adds explicit consent/archive behavior and account-scoped local browser storage. Six synthetic account-isolation scenarios were executed against the branch's actual extracted helper functions during this review; all six passed.
- PR #29 (`sem-cloud-sync-coalescing-fix`), based on #22, adds a pending-sync pass and guards account changes. Three synthetic sync scenarios were executed against the branch's actual `syncCurrentData` function during this review; all three passed.
- PR #15 (`sem-cloud-prototype-inline-handler-hardening-v2`) adds delegated handlers and static/browser tests for the cloud prototype controls.
- PR #27 (`sem-sync-schema-mapping-review`) includes a recovered historical SQL migration and a documented read-only RLS baseline. The live Supabase project was not queried during this review.

These are useful mitigations, not release approval. PR #22 and #29 remain drafts; #15 and #27 remain separate draft branches. The current root archive and default branch are unchanged. PR #29's document explicitly says it does not provide conflict-safe offline sync, server-authoritative revisions, durable outbox behavior or deletion tombstones. Its backup importer avoids deleting the existing workspace before merge, but still needs strict versioned validation, size limits, collision preview and robust recovery.

