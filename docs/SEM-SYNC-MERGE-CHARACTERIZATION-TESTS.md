# SEM Studio Sync Merge Characterization Tests

**Status:** Phase 0 test harness — characterization only  
**Application baseline:** SEM Studio Online prototype  
**Test data:** Synthetic in-memory records only

## Purpose

The tests in `teacher-assistant-mvp/sem-studio-sync-merge-characterization.test.cjs` load the current `mergeById` function from the SEM Studio prototype source and exercise it with disposable JavaScript objects. They do not sign in, call Supabase, access browser storage, or mutate application or cloud data.

## Verified current merge behavior

When the remote collection and local collection contain the same record ID, the current implementation inserts the remote version into a map first and only adds local records whose IDs are not already present. The remote value therefore wins even when the local object represents a newer offline edit.

The tests deliberately characterize this existing behavior so CI can detect accidental changes to the baseline while the remediation is designed. **A passing characterization test does not mean offline synchronization is safe.**

The current merge also retains cloud-only and local-only records with distinct IDs.

## Required future sync behavior

A later conflict-safe implementation must replace the same-ID remote-wins behavior with an explicit concurrency contract:

- retain the last acknowledged server revision;
- detect when both local and cloud copies changed from that revision;
- preserve both versions until a safe merge or explicit user resolution;
- never use device timestamps as the sole conflict authority;
- isolate pending operations and conflict copies by authenticated account/workspace;
- test deletion tombstones, retries, partial failures and recovery.

The separate conflict-core prototype in `test-online/SEM-Studio-Online/sync-conflict-core.cjs` explores this decision contract, but it is not connected to the application or database.

## Account-scoped local storage and legacy import consent

The tests in `teacher-assistant-mvp/sem-studio-account-storage-isolation.test.cjs` exercise the current `activateUserStorage` helper with an in-memory `localStorage` substitute.

- Existing account-scoped workspaces are restored by account ID.
- A different account receives its own seed workspace rather than another account's scoped records.
- An unowned legacy workspace triggers an explicit import-consent prompt at sign-in.
- If the user agrees and the legacy JSON is valid, it is assigned to that account.
- If the user declines, SEM starts a fresh account workspace and archives the old JSON under that account's own archive key. The shared unowned key is removed so another account is not offered that archive.
- The signed-in account can export its archive from Settings and use the existing backup-import flow later.
- Invalid legacy JSON is preserved in the account archive rather than silently claimed or discarded.

This replaces the earlier automatic first-login adoption behavior. The tests cover browser-local account separation only; they do not test Supabase RLS, server-side authorization, cross-device access, session revocation or a shared operating-system profile.

## Safety boundary

No schema, RLS policy, database record, auth session, storage bucket, live account, deployment or publishing workflow is changed by these tests.

Browser local storage is not encrypted and is not a secure vault. The current browser `confirm()` prompt is a prototype safeguard; replace it with an accessible in-app dialog and complete visual and assistive-technology testing before broad release.
