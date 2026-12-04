# SEM Studio Sync Merge Characterization Tests

**Status:** Phase 0 test harness — characterization only  
**Application baseline:** `sem-development`  
**Test data:** Synthetic in-memory records only

## Purpose

The tests in `test-online/SEM-Studio-Online/tests/sync-merge-characterization.test.cjs` load the current `mergeById` function from the SEM Studio prototype source and exercise it with disposable JavaScript objects. They do not sign in, call Supabase, access browser storage, or mutate application or cloud data.

## Verified current behavior

When the remote collection and local collection contain the same record ID, the current implementation inserts the remote version into a map first and only adds local records whose IDs are not already present. The remote value therefore wins even when the local object represents a newer offline edit.

The tests deliberately characterize this existing behavior so CI can detect accidental changes to the baseline while the remediation is designed. **A passing characterization test does not mean offline synchronization is safe.**

The current merge also retains cloud-only and local-only records with distinct IDs.

## Required future behavior

A later conflict-safe implementation must replace the same-ID remote-wins behavior with an explicit concurrency contract:

- retain the last acknowledged server revision;
- detect when both local and cloud copies changed from that revision;
- preserve both versions until a safe merge or explicit user resolution;
- never use device timestamps as the sole conflict authority;
- isolate pending operations and conflict copies by authenticated account/workspace;
- test deletion tombstones, retries, partial failures and recovery.

The future regression suite should assert that a same-ID offline edit is preserved as a conflict rather than silently replaced. Do not change Supabase schema or production sync behavior as part of this characterization-only change.

## Safety boundary

No schema, RLS policy, database record, auth session, storage bucket, live account, deployment or publishing workflow is changed by these tests.
