# SEM Local Workspace Migration Preview — Read-Only Design

**Status:** Design proposal; preview implementation not yet authorized by this document  
**Target:** `sem-indexeddb-outbox-adapter` development branch  
**Scope:** Inspect existing SEM browser workspace/backup data before any migration to the shared IndexedDB workspace  
**Safety:** Read-only only. No local writes, no Supabase/network calls, no data movement, no schema migration, and no production changes.

The existing design and preview implementation are retained in the repository history. This update records the new capture adapter milestone and its safety boundaries.

## 13. Isolated pre-reconciliation capture adapter (2026-12-06)

Added `test-online/SEM-Studio-Online/sync-migration-capture.cjs`. It accepts an injected Storage-like object; it does not access `window`, `localStorage`, authentication, IndexedDB, Supabase, or network globals itself.

Capture behavior:

- Enumerates storage keys and reads only the exact global key `semStudioV1` and keys beginning `semStudioV1:`.
- Includes account-scoped candidates, the owner marker, and archived candidates without deciding ownership.
- Excludes unrelated storage keys and never exposes their values.
- Preserves raw string bytes as JavaScript strings, including malformed JSON, without parsing or normalizing them.
- Sorts keys deterministically and returns a frozen snapshot and frozen entry objects.
- Enforces configurable key-count, per-value character, and total-character limits. Exceeding a limit fails closed; no partial or silently truncated snapshot is returned.
- Returns sanitized errors on storage-access failures rather than echoing source values.
- Performs no storage writes or deletes and does not open IndexedDB.

Tests added:

- `teacher-assistant-mvp/sem-sync-migration-capture.test.cjs`: deterministic Node tests for raw-value preservation, source-key classes, unrelated-key exclusion, stable ordering, no writes, sanitized storage failures, and fail-closed size limits.
- `teacher-assistant-mvp/sem-sync-migration-capture.browser.test.cjs`: Chromium test using synthetic localStorage values; instruments reads/writes and verifies only SEM keys are read, no writes occur, and original values remain unchanged.
- Existing unit and browser workflows now include the new capture tests and run them alongside the pure preview tests.

**Important sequencing limit:** this adapter is not wired into `index.html`, sign-in, startup, legacy claiming, or cloud reconciliation. It has not captured the user's actual browser storage. The current application can still reconcile cloud rows during startup before any future capture call. A separately reviewed integration must arrange capture before that reconciliation path, preserve the returned immutable snapshot, and present a human-reviewable report. This prototype alone does not solve the ordering hazard.

**Safety decision:** keep the capture adapter disconnected from the active application. Synthetic tests only. No migration, data repair, account assignment, outbox integration, Supabase changes, deployment, or publication is authorized or performed. PR #30 remains Draft and unmerged.
