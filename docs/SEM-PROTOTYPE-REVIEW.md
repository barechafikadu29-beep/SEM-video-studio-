# SEM Studio Prototype Review

**Review date:** 2026-12-03  
**Repository:** `barechafikadu29-beep/SEM-video-studio-`  
**Branch:** `sem-development`  
**Reviewed application:** `test-online/SEM-Studio-Online/index.html`  
**Related architecture:** `docs/SEM-MASTER-ARCHITECTURE.md`

## Executive summary

The current application is an early cloud-connected media workspace. It supports account sign-in/sign-up, episode scripts, a content calendar, media metadata, approval-status changes, local backup export/import and synchronization of three record types to Supabase. It is not yet an AI production studio or an automated publishing system.

The review found a data-loss risk in backup import and a local browser-storage isolation risk when multiple accounts use the same browser. Both were addressed in the current prototype revision. The database schema matches the fields currently used by the sync code; the earlier suspected plan/media column mismatch was not confirmed.

## Verified application capabilities

- Supabase email/password authentication through the Supabase JavaScript client.
- Script records synchronize with `public.sem_scripts`.
- Content plans synchronize with `public.sem_content_plans`.
- Media metadata records synchronize with `public.sem_media_assets`.
- Local browser storage supports offline/local persistence.
- Approval is currently a status change on script records; it does not publish content.
- Media records store a URL or filename only. Actual media-file upload/storage is not implemented.
- The app does not currently connect AI script generation, translation, voice generation, video rendering or direct social publishing.

## Database inspection

Supabase project `sem-studio` was reachable and reported healthy status during this review.

| Table | Columns relevant to current app | Rows observed | RLS |
|---|---|---:|---|
| `sem_scripts` | id, user_id, title, category, language, format, script_text, status, created_at, updated_at | 2 | Enabled |
| `sem_content_plans` | id, user_id, title, platform, language, planned_date, status, notes, created_at | 0 | Enabled |
| `sem_media_assets` | id, user_id, title, media_type, language, file_url, notes, created_at | 0 | Enabled |
| `sem_approval_items` | id, user_id, title, content_type, language, status, scheduled_for, notes, created_at | 0 | Enabled |

The app's plan and media sync field names match the inspected schema. The `sem_approval_items` table currently exists but the prototype approval queue uses the script status field instead.

### Row-level security checks

All four tables had RLS enabled. The inspected policies target the `authenticated` role and constrain both row visibility/modification and inserted/updated ownership to the signed-in user's `auth.uid()`. This is a positive baseline check, not a complete security audit of the entire Supabase project.

### Auth security warning

Supabase's project checks reported **Leaked Password Protection Disabled**. Enable the protection in the Supabase Auth security/password settings. Supabase documentation currently lists this feature as available on the Pro plan and above; if this project is on Free, the setting may not be available. This is a dashboard setting and was not changed by this review.

## Changes made in this review

The prototype file was updated on `sem-development`:

1. **Account-scoped local storage:** browser data is now stored under a key associated with the signed-in user. Existing unscoped local data is assigned to the first account that signs in on that browser; a different account receives its own local workspace.
2. **Safer cloud loading:** records already on the cloud are merged with account-scoped local records by record ID rather than blindly replacing the local workspace.
3. **Non-destructive backup import:** imports now merge records into the current workspace. The previous behavior that deleted all three cloud tables before attempting an import has been removed.
4. **Explicit sync feedback:** the import message tells the user to check the cloud status indicator because sync errors are reported separately.

The updated file was fetched again from GitHub and the expected changes were verified in the saved source.

## Remaining risks and next work

### High priority

- Enable Supabase leaked-password protection.
- Test sign-up, sign-in, sign-out and account switching using two test accounts, confirming that each account sees only its own records.
- Test backup export/import with a disposable test account and verify that a failed sync does not delete cloud records.
- Add automated checks for local/cloud merge, ownership, malformed imports and offline/retry behavior.

### Medium priority

- Pin the Supabase JavaScript CDN dependency to a tested version and document upgrade checks.
- Decide whether the approval workflow should use `sem_approval_items` or remain a script status field; avoid maintaining two competing approval sources.
- Add safe archive/delete behavior with explicit confirmation and clear cloud/local semantics.
- Add actual file uploads through a private Supabase Storage bucket with user-scoped storage policies, file size/type validation and retention rules.
- Improve status, accessibility, keyboard navigation, error messaging and small-screen usability.
- Add a deployment smoke-test checklist and record the production URL only after verifying the live build.

### Later phases

- Teacher-controlled AI script drafting and translation.
- Narration/voice and presenter workflows.
- Video rendering and media processing.
- Human review and approval before any external publication.
- Integrations for social channels only after account authorization, platform policy review and end-to-end tests.

## Safety and scope notes

- Do not put Supabase secret/service-role keys, passwords, access tokens or private learner data in browser code or the public repository.
- Keep private portraits, student photos, voice recordings and school records out of the public repository unless explicitly authorized.
- Do not describe planned capabilities as implemented.
- Preserve existing records and use backups plus reversible changes before schema or import changes.

## Additional sync review finding — 2026-12-04

A follow-up source review identified a remaining offline-edit conflict risk in `test-online/SEM-Studio-Online/index.html`:

- `loadCloud()` inserts remote records into a map first, then adds local records only when their IDs are absent.
- If a local offline edit and a cloud record share the same ID, the remote record wins without comparing modification timestamps or revisions.
- The local edit can therefore be replaced during the next cloud load.
- The current client sends `updated_at` for script upserts but does not compare revisions during merge; the reviewed plan and media table schemas do not list a common `updated_at` field.
- The current merge-by-ID must not be described as conflict-safe offline synchronization.

This finding is documented with a phased remediation and test plan in [SEM Studio Sync Conflict and Recovery Plan](SEM-STUDIO-SYNC-CONFLICT-AND-RECOVERY-PLAN.md). No data or schema changes were made during this review. Preserve existing records and demonstrate the behavior only with disposable test accounts before implementing a migration.
