# SEM Studio — Cloud Sync Coalescing Fix

**Status:** isolated application reliability fix on a draft branch.  
**Base:** `sem-legacy-workspace-import-consent`.

## Problem

The browser sync function returned immediately whenever another sync was in progress. If a teacher saved a second edit while the first cloud request was pending, the second save was persisted locally but its sync request was silently discarded. The first request used arrays built from the earlier state, so the newest edit could remain unsynced while the UI reported a successful cloud sync.

## Change

- A sync request arriving during an active sync sets a pending-work flag.
- Each pass takes a JSON snapshot of the current workspace before constructing Supabase upserts.
- After the active request completes, the runner performs another pass when a save arrived in the meantime. Multiple overlapping saves are coalesced into the newest snapshot.
- Each pass captures the active user ID and account-scoped storage key. A response from an old account cannot mark a newly active account as synced.
- A cloud error continues to display a sync failure; it is not reported as success.

## Verification

The focused Node tests extract the actual `syncCurrentData` function from the application HTML and use synthetic data plus a mocked Supabase client. They cover:
1. A save arriving while a request is pending causes a second pass containing the latest edit.
2. A failed cloud write does not report success.
3. An old-account request does not mark a newly active account as synced.

No real Supabase session or user records are used.

## Remaining limitations

This does **not** make the current synchronization protocol conflict-safe or offline-durable. The prototype still uses direct client upserts, has no server-authoritative revision/CAS RPC, has no durable IndexedDB outbox, and does not implement deletion tombstones. The remote-wins merge behavior remains separately characterized as unsafe. This change only prevents a concurrent local save from being silently skipped by the current single-flight sync guard.

Do not interpret a successful upsert as proof that all future offline edits are conflict-safe. Integrate the durable outbox only after the server-side contract, disposable database tests, RLS checks and conflict UI are complete.

## Safety boundary

The change is limited to the browser prototype, isolated synthetic tests and a focused CI workflow. It does not modify the database, RLS, Supabase settings, production records, authentication settings, publishing or deployment.
