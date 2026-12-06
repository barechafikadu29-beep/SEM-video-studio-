# SEM local data protection: backup and recovery design

**Status:** Design proposal with a limited isolated export prototype; not connected to the application  
**Date:** 2026-12-05  
**Scope:** Isolated SEM browser workspace and durable outbox prototype  
**Safety:** No production Supabase changes, app integration, migration, deployment, or publication is authorized by this document.

## 1. Objective

Protect teacher-authored scripts, lesson plans, media metadata, approval records, pending operations, and deletion tombstones from accidental loss caused by browser storage eviction, private browsing behavior, device loss, profile reset, corruption, or an interrupted application update.

IndexedDB is useful durable browser storage, but it is not a guaranteed backup. The browser or user can remove it, storage can become unavailable, and a successful local transaction does not prove that a cloud copy exists. SEM must communicate these distinctions clearly.

## 2. Data safety principles

1. **Local save is not cloud backup.** Show separate, truthful states for saved locally, queued for sync, acknowledged by server, and included in a verified backup.
2. **Never silently discard unsynced work.** Logout, account switching, storage errors, restore, and cleanup must preserve pending operations and tombstones unless an authorized user explicitly chooses a documented destructive action.
3. **Back up the whole recovery unit.** A workspace backup must include visible records, pending immutable operations, tombstones, and the metadata needed to interpret them together. Exporting only visible rows can resurrect deleted records or omit unsynced edits.
4. **Account boundaries are strict.** A backup is scoped to one local account partition. Its account identifier is a partition label, not proof of identity or authorization. Never import one account's data into another account automatically.
5. **Restore is non-destructive by default.** Preview and validate before writing. Do not overwrite existing records, clear a database, drop tombstones, or rebase operations implicitly.
6. **Cloud authority remains server-side.** A local backup cannot establish ownership, server revision, or authorization. The server must continue to derive ownership from the authenticated principal.
7. **No credentials in backups.** Never export access/refresh tokens, passwords, API keys, session cookies, or browser authentication state.

## 3. Proposed backup envelope

A future versioned JSON envelope should contain:

- format: fixed identifier such as sem-workspace-backup.
- formatVersion: positive integer for the envelope schema.
- createdAt: diagnostic timestamp; never used to resolve concurrent edits.
- productVersion: SEM application version, when available.
- accountPartition: opaque local partition label, with clear warning that it is not authorization evidence.
- records: validated visible workspace rows, including record type, record ID, local revision metadata, record payload, and update timestamp.
- tombstones: all retained deletion tombstones.
- pendingOperations: all pending/in-flight/blocked operations represented in a safe export state. An exported in-flight operation must be normalized to a recoverable pending state; never export a live lease token as reusable authority.
- integrity: checksum or authenticated-encryption metadata for detecting accidental corruption or protecting confidentiality, depending on the selected implementation.

The envelope must not contain browser database internals, raw IndexedDB keys beyond the defined schema, access tokens, lease secrets, or undocumented fields.

## 4. Export requirements

1. Read records, tombstones, and operations from one consistent IndexedDB read-only transaction covering all required stores.
2. Validate every stored row before serialization. If any row is malformed, fail the export and identify the affected category without silently omitting it.
3. Preserve exact JSON values, explicit nulls, record IDs, revisions, operation IDs, and tombstone linkage.
4. Normalize in-flight delivery metadata for recovery while retaining immutable request identity and payload.
5. Include a manifest with counts by category and a clear statement of whether pending operations exist.
6. Do not mark the backup verified until serialization, size checks, integrity generation, and a read-back validation all succeed.
7. Warn users to store backup files in a private, trusted location; school/student data may be sensitive.
8. If encryption is offered, use a well-reviewed Web Crypto construction with a user-held passphrase, a unique random salt and nonce, and a deliberately selected password KDF. Never invent a custom cipher. Losing the passphrase means the encrypted backup cannot be recovered.
9. A checksum detects accidental corruption but does not authenticate the file or prove who created it.

## 5. Restore and import requirements

Restore must initially be a preview-only operation:

- Parse the envelope with strict size and structural limits before allocating large objects.
- Validate format/version, required fields, JSON-only values, allowed record types, IDs, revisions, timestamps, and operation/tombstone relationships.
- Reject duplicate composite keys, duplicate operation IDs with differing content, mismatched record identities, malformed tombstones, and unsupported future versions.
- Clearly identify account-partition mismatch. Require explicit authenticated account selection and never silently merge across accounts.
- Show counts for new records, already-existing records, pending operations, tombstones, and conflicts.
- Never resolve same-ID conflicts by last-write-wins, timestamps, file order, or collection order.
- Preserve the original immutable operation ID and payload when retrying an operation whose server outcome is unknown. Do not create a new operation or change its expected revision merely because a backup was restored.
- Do not automatically replay restored operations until server idempotency, current authenticated ownership, and conflict state have been checked.
- Do not remove tombstones because a backup is older or because a remote snapshot has a higher revision.
- Commit a confirmed import atomically, or stage it in a separate isolated database and expose it only after validation succeeds. A partial import must never appear as a complete restore.
- Keep a recovery copy of the pre-restore workspace until the new state has been verified and the user explicitly accepts finalization.

## 6. Storage failure and quota behavior

A future implementation should distinguish at least:

- QuotaExceededError: transaction could not persist because storage quota was exceeded.
- UnknownError / AbortError: transaction failed or was aborted; exact cause may not be knowable.
- SecurityError / unavailable storage: browser context does not permit access.
- Open/upgrade blocked: another tab may still hold a database connection.
- Corrupt persisted data: data exists but fails schema/JSON validation.

On any write failure:

1. Report that the attempted change was not confirmed as saved.
2. Do not update the UI to a saved/queued state before transaction completion.
3. Preserve the last known committed state and pending operations.
4. Do not automatically delete old records, tombstones, or pending operations to free space.
5. Offer a safe export/recovery path only if reads still work; do not claim export succeeded until verified.
6. Capture a bounded diagnostic code and safe metadata, not the teacher's full content or credentials.
7. Retry only after an explicit, bounded policy and a fresh transaction; avoid infinite retry loops.

Browser storage estimates and persistence requests may be useful signals, but neither guarantees that data will never be evicted. They must not be represented as a backup.

## 7. Recovery scenarios to test

### Unit and adapter tests
- Export contains visible records, pending operations, and tombstones from a consistent snapshot.
- Malformed persisted data causes export to fail rather than silently omit rows.
- In-flight operation export is recoverable and does not preserve a live lease token.
- Invalid envelope, unknown version, duplicate keys, oversized payload, and mismatched record IDs are rejected before writes.
- Account-partition mismatch is never silently accepted.
- Restore conflict preview leaves the destination unchanged.
- Injected write failure leaves no partial imported state.
- Restored unknown-outcome operations retain immutable IDs and payloads.
- Tombstones survive backup/restore and continue blocking stale snapshots.

### Real-browser tests
- Browser storage API unavailable and private-context-like failures are reported truthfully.
- Simulated quota failure does not produce a false saved indicator.
- Export and read-back validation work after reload.
- A second tab writing during export cannot produce a mixed-time backup.
- Interrupted restore leaves the original workspace usable.
- Multi-tab version changes close connections safely and do not corrupt recovery data.

### Operational tests
- Test manual backup before browser/profile/device replacement.
- Test restore to a clean profile and verify counts/content.
- Test backup containing unsynced operations without sending them automatically.
- Test a backup from an older schema version using an explicit migration path.
- Test a corrupted or truncated file and confirm the existing workspace is unchanged.

## 8. User-facing status language

Use precise states, for example:

- **Saved on this device** — the local transaction completed.
- **Waiting to sync** — a durable operation is queued locally.
- **Synced** — the server returned and the client committed a matching acknowledgement.
- **Backup verified** — a backup file was serialized and successfully read back and validated.
- **Not saved** — the attempted local transaction failed.
- **Recovery needed** — storage or persisted data could not be safely read.

Never label local-only data as cloud-saved or backed up.

## 9. Release gates

Before implementing restore into the live SEM application:

1. Define the final versioned envelope against the actual SEM table schemas.
2. Implement export first and test consistency, privacy, and integrity.
3. Implement preview-only import validation before any write capability.
4. Add an isolated staging/restore path with atomic commit and rollback tests.
5. Test browser quota, eviction signals, private-context behavior, and multi-tab access in supported browsers.
6. Establish clear user consent, school data-retention rules, and encryption/passphrase recovery guidance.
7. Keep the outbox disconnected from the current direct Supabase path until the separate server-contract, JWT/PostgREST, permissions, migration, and single-writer cutover gates pass.
8. Require explicit human approval before production integration or deployment.

## 10. Current implementation boundary

The isolated workspace prototype now includes a limited `exportBackup(accountId, productVersion)` operation. It reads records, tombstones, and pending delete operations in one read-only IndexedDB transaction; scopes the export to one account partition; rejects rows whose account partition cannot be established; validates included rows; normalizes in-flight operations to pending; omits lease metadata; serializes and reads the JSON back; and returns a structural-validation result with category counts.

The export currently uses no checksum or authenticated integrity mechanism (`algorithm: none`), no encryption, no passphrase, and no authenticity proof. Read-back validation confirms serialization/structure only; it does not prove long-term file durability, confidentiality, or cloud backup. There is no file download UI, import, restore, quota recovery, guaranteed persistence, or application integration. The workspace prototype currently models pending delete operations; it is not yet a complete export of every production SEM workflow.

Existing prototype capabilities also include atomic local delete/tombstone/operation transactions, conservative remote snapshot insertion, account-local partitioning, and regression tests for rollback, malformed persisted rows, account scoping, and backup export. None of these capabilities are connected to live Supabase or the production application.

## 11. Preview-only import validator prototype

A separate pure validator now accepts serialized JSON text and an explicitly selected local account-partition label. It checks the format identifier and exact supported version, envelope timestamps and product version, configured byte ceiling, array/object shapes, supported record types, record identity and revisions, duplicate record/tombstone/operation identities, account partition consistency, pending-delete/tombstone linkage, delivery lease exclusion, and manifest counts.

A successful result is a count-and-status preview only. The validator reports `importMode: preview-only` and `writesPerformed: false`; it does not open IndexedDB, mutate storage, authenticate the backup creator, prove cryptographic integrity, authorize the selected account, resolve conflicts, replay operations, or restore data. The default serialized-input ceiling is currently 25 MiB and is a prototype limit, not yet a user-facing product commitment.

The prototype accepts the current version-1 export envelope, whose integrity metadata explicitly uses `algorithm: none` and structural JSON read-back validation only. It is not a cryptographic authenticity or corruption-detection mechanism. This validator currently covers the isolated workspace export format, which still models pending delete operations rather than every production SEM workflow.


## 12. Read-only restore conflict report (next isolated milestone)

After the pure envelope validator succeeds, the next safe milestone is a separate comparison function that accepts the validated backup preview plus an explicitly supplied, read-only snapshot of the destination workspace. It must not open IndexedDB, perform writes, contact Supabase, authenticate a user, or replay pending operations. The caller is responsible for obtaining the destination snapshot from an isolated test adapter; no production application integration is implied.

### Required comparison outcomes

Classify each item by its composite identity and relevant immutable metadata. The report should distinguish:

- **New record candidate:** the backup contains a visible record and the destination has neither that record nor a tombstone for the same identity.
- **Already present:** the destination has the same record identity and equivalent content/revision, or already contains the exact same tombstone/operation.
- **Record conflict:** the same record identity exists with different content or incompatible revision metadata. Do not select a winner.
- **Tombstone protection:** a destination tombstone exists for a record identity in the backup. Never propose restoring that visible record over the tombstone.
- **Delete review required:** the backup contains a tombstone while the destination still has a visible record for that identity. Do not delete it automatically.
- **New tombstone candidate:** the backup contains a tombstone and the destination has neither a matching tombstone nor a visible record for that identity. This is only a preview classification, not permission to write it.
- **Tombstone conflict:** the same tombstone identity exists with incompatible operation ID or expected revision. Do not replace either version.
- **Pending operation candidate:** a validated pending operation is absent from the destination. Report it as unsent recovery data only; never dispatch it.
- **Operation conflict:** the same operation ID exists with different immutable request content, scope, or expected revision. Never reuse an operation ID for different content.

The comparison must use the full identity tuple (account partition, record type, record ID) for records and tombstones, and immutable operation ID plus full request identity for operations. It must not rely on timestamps, array order, file order, last-write-wins, or a higher revision alone to resolve a conflict.

### Report shape and privacy

Return a deterministic, versioned summary containing the selected account partition, backup format version, destination snapshot version, per-category counts, and a list of classifications. Each classification may expose the minimum identifiers needed for a user to locate an item, but must not include lesson text, student information, credentials, tokens, lease data, or full record payloads by default. Do not log payloads. If a destination snapshot is incomplete or cannot be validated, fail the entire comparison rather than report a misleading clean preview.

The report must state explicitly:

- `previewOnly: true`
- `writesPerformed: false`
- `networkRequestsPerformed: false`
- `pendingOperationsDispatched: false`
- `conflictsAutomaticallyResolved: 0`

A report is advisory, not an authorization decision or proof that the destination can safely accept a restore. The selected local account partition remains a scope label, not authentication evidence.

### Tests required before any write-capable restore work

- Identical record and operation snapshots are classified as already present.
- Same record identity with changed payload or revision is classified as a conflict.
- A local tombstone blocks a backup record even when the backup record has a higher revision or later timestamp.
- A backup tombstone against a visible destination record is review-required and causes no deletion.
- Matching tombstones and pending operations are recognized without replay.
- Reused operation ID with changed payload, scope, or expected revision is an operation conflict.
- Cross-account input, malformed destination snapshots, duplicate identities, and incomplete snapshots fail closed.
- Output is deterministic regardless of input array order.
- Report output contains no record payloads, student content, credentials, or delivery lease metadata.
- The comparison leaves both supplied input objects unchanged.

This milestone is deliberately read-only. Any future restore writer requires a separate design review, atomic staging/commit and rollback tests, explicit user confirmation, and the release gates in Section 9.


## 13. Read-only conflict preview prototype boundary

A pure comparison module now implements the Section 12 preview milestone. It validates the serialized backup with the existing preview-only envelope validator, then compares it with a caller-supplied destination snapshot that must explicitly identify the same account partition and declare itself complete. The destination snapshot is structurally checked for supported record types, valid identities/revisions/timestamps, duplicate keys, visible-record/tombstone overlap, and exact pending-delete/tombstone linkage.

The report classifies new record candidates, already-present records/tombstones/operations, record conflicts, tombstone protections, delete-review-required cases, new tombstone candidates, tombstone conflicts, pending-operation candidates, and operation conflicts. It uses stable JSON comparison for record payloads and immutable delete-request identity for operations. Classification order uses locale-independent code-point comparison so report ordering does not depend on the machine's locale.

The report contains identifiers and category/status labels only; it does not return record payloads. It explicitly reports preview-only status, no writes, no network requests, no pending-operation dispatch, and zero automatically resolved conflicts. Inputs are not intentionally mutated. The test suite covers account mismatch, incomplete/malformed snapshots, duplicates, operation-ID collisions, tombstone protections, record conflicts, deterministic ordering, and payload omission.

This remains an isolated pure function. It does not read IndexedDB itself, establish that the supplied destination snapshot is truly complete or current, authenticate the user, authorize a restore, write records, replay operations, contact Supabase, or integrate with the SEM application. A caller must obtain a consistent local snapshot safely; a future restore writer remains out of scope and requires separate design and release approval.

## 14. Read-only IndexedDB recovery snapshot implementation

The isolated workspace adapter now exposes `readSnapshot(accountId)` for the conflict-preview caller. It reads the `records`, `tombstones`, and `operations` object stores in one IndexedDB **read-only transaction**, then validates and returns a versioned snapshot with:

- `accountPartition`: the requested local partition label (not authentication or authorization).
- `snapshotVersion: sem-workspace-indexeddb-v1`.
- `capturedAt`: the adapter's capture timestamp.
- `complete: true`, only after all three store reads and validations succeed.
- Account-scoped `records`, `tombstones`, and `pendingOperations`, deterministically sorted.

The reader fails closed when it encounters a row whose account partition is missing, malformed, or padded; malformed row metadata; unsupported record types; invalid IDs, revisions, or timestamps; duplicate identities; a record/tombstone overlap; duplicate operation IDs; or a pending delete without its matching tombstone. Rows belonging to other valid account partitions are omitted from the returned snapshot.

For pending operations, the returned recovery view strips delivery lease fields and normalizes the operation state to `pending`. These transformations apply only to cloned return values: the reader does not rewrite stored rows or clear their original in-flight lease metadata. The adapter integration test verifies that the stored lease remains unchanged after snapshot creation.

The conflict-preview integration test now consumes the adapter's actual `readSnapshot()` output, including its capture timestamp. The latest verified branch commit is `f8b82bac3893cfa5133818f341f0867ce7850a49`; all five pull-request workflows passed for that exact commit, including the IndexedDB/browser workflow.

### Remaining verification and limits

- A dedicated real-browser cross-tab race test has now been added in `browser-tests/indexeddb-workspace.spec.cjs`. It seeds 40 records, races deletes from one tab against `readSnapshot()` in a second tab, and checks that each identity appears as either a visible record or a matching tombstone plus pending delete operation, never a partial combination.
- The test was included in the browser workflow configured for Chromium, Firefox, and WebKit. The workflow log confirms the new test passed in all three engines; the complete Playwright suite reported **81 passed (28.2s)** on commit `847f356e9c1c4f36bc49a4856c7581508f5df8bc`, and all five PR workflows passed for that exact commit.
- This verifies the implemented test scenario in the configured CI matrix; it does not prove behavior in every browser version, device, storage failure mode, or production application path.
- This is still an isolated adapter API. It is not wired into the current SEM application, live Supabase, a download flow, or any restore writer.
- The snapshot is a local recovery view, not proof of account identity, server authority, backup durability, or cryptographic integrity.
- Lease metadata is omitted from the returned snapshot; the source IndexedDB operation rows are not modified.
- No credentials scanning, encryption, checksum/authenticity, cloud backup, restore, or automatic replay is provided by this reader or the conflict preview.

The next safe milestone is the dedicated browser-level concurrent-tab snapshot test, followed by documenting the observed result. Any write-capable restore or production integration remains subject to separate review and explicit authorization.


## 15. Current application sync boundary and integration gates

A source review of `test-online/SEM-Studio-Online/index.html` on the current branch identifies the following behavior in the existing application. This is a code-path review, not a live-data test.

### 15.1 Existing application behavior

- The active application workspace is serialized under `semStudioV1` or an account-scoped localStorage key. The application calls `localStorage.setItem()` before starting its cloud upsert flow.
- `save()` persists the complete in-memory workspace locally and then calls `syncCurrentData()` for a signed-in user.
- `syncCurrentData()` normalizes non-UUID local IDs in the in-memory collections, clones the complete workspace, and issues collection-level Supabase upserts for `sem_scripts`, `sem_content_plans`, and `sem_media_assets`. It does not currently send `sem_approval_items` in this batch.
- The upsert batches use `onConflict: 'id'`. They do not include a revision compare-and-swap, immutable operation receipt, or deletion tombstone contract. A failed batch reports a sync issue, but the existing localStorage record is not represented as a durable per-operation queue.
- `loadCloud()` fetches the three cloud collections, maps them into the application shape, then merges remote rows first and appends local rows only when their IDs are absent remotely. For a matching ID, the remote row wins in this merge. It then persists the merged workspace and calls `syncCurrentData()`.
- `removePlan()` removes a plan from the in-memory array and localStorage before issuing a direct Supabase DELETE for UUID IDs. If that request fails, the plan is already absent locally and there is no durable delete operation or tombstone in the current application storage path.
- New local episodes, plans, and media entries initially use timestamp-prefixed IDs rather than UUIDs; UUID normalization occurs later in `syncCurrentData()`. This is another reason a future outbox adapter must define identity creation and migration before it receives writes.
- The current `backup()` exports the in-memory `data` object as a simple JSON file. It does not include a verified consistent snapshot, account/owner proof, IndexedDB outbox rows, deletion tombstones, or a cryptographic integrity mechanism. The current import path merges collections into the local workspace and then calls `save()`; it is not the isolated validator/restore-preview workflow described in Sections 11–13.
- `resetData()` replaces the local workspace with sample data and calls `save()`. It is not a cloud-wide deletion or a safe restore operation; the full-collection upsert behavior must not be interpreted as deleting cloud rows that are absent locally.

### 15.2 Integration hazards

1. **Two independent local stores would not make an atomic save.** The current app writes localStorage, while the outbox prototype writes IndexedDB. Writing one and then the other creates a crash window: the workspace change may exist without its delivery operation, or a queue operation may exist without the corresponding workspace state.
2. **A second writer could race with the existing sync path.** If the outbox sender and `syncCurrentData()` both write the same cloud tables, operation ordering, revision expectations, retries, and acknowledgements become ambiguous.
3. **Remote-first merge is not conflict-safe.** The current merge selects remote content for matching IDs without comparing local and remote revisions or presenting a conflict. The outbox prototype does not currently repair this behavior because it is not connected to `loadCloud()`.
4. **Deletes are especially unsafe to bridge by inference.** A missing local row does not prove that the user intended a delete. The current direct DELETE path has no durable tombstone if the request fails. A future migration must capture an explicit delete intent before the old path is disabled.
5. **Identity normalization needs a one-time, recoverable plan.** Existing local IDs may be non-UUID values while the cloud tables use UUID primary keys. Do not silently generate new IDs on every retry, and do not assume the existing local and cloud rows can be paired without a reviewed mapping.
6. **The current backup/import UI is not interchangeable with the isolated recovery format.** Do not feed the simple app JSON directly to the IndexedDB preview validator or claim that the current download is a complete recovery backup.

### 15.3 Required gates before any application integration

The following are mandatory design and test gates. Passing the isolated adapter tests alone does not authorize application integration.

- **Choose one authoritative local transaction boundary.** Prefer moving the application workspace and outbox into a shared IndexedDB database so a user edit and its immutable delivery operation can be committed in one transaction. If a staged migration must temporarily use two stores, specify and test a write-ahead/reconciliation protocol with crash injection at every boundary; do not use best-effort dual writes.
- **Define record identity and normalized payloads per table.** Preserve existing UUIDs; map legacy IDs deterministically; include all required fields and explicit null/default semantics; validate each record type against the reviewed server contract. Never send partial objects to the current replacement-style server prototype.
- **Make the outbox the sole cloud writer for migrated record types.** Disable or isolate direct collection upserts and direct deletes for each migrated type only after the new path has passed staged tests. Do not run the old and new writers concurrently.
- **Replace remote-first merge with revision-aware reconciliation.** Require server revisions, conflict receipts, tombstone handling, and a human-readable conflict workflow. No last-write-wins or implicit overwrite.
- **Preserve deletion intent durably.** In one local transaction, update the visible workspace state, create the tombstone, and create the immutable delete operation. Do not infer deletes from missing rows in a full snapshot.
- **Design account transition behavior.** Sign-out, account switching, session expiry, offline mode, and multiple tabs must not expose one account's workspace to another or discard pending operations. Local account partition strings are not authorization.
- **Rebuild backup and restore around the complete recovery unit.** Export visible records, tombstones, and pending operations from one consistent transaction. Validate and preview before any write. Restore must be separately designed, staged, rollback-tested, and explicitly confirmed.
- **Test realistic failures.** Include browser reload/termination between writes, quota/storage errors, offline edits, duplicate delivery, unknown network outcomes, concurrent tabs, stale cloud snapshots, account switching, legacy ID conversion, and partial server failures.
- **Review security and production contracts independently.** Confirm RLS, minimum grants, server-derived ownership, idempotency receipt retention, revision/CAS behavior, tombstone retention, payload allowlists, and function privileges in a disposable environment first. No production Supabase changes are implied or authorized.
- **Use a staged, reversible rollout.** Back up and inventory existing local/cloud records, provide a read-only migration preview, compare counts and identities, preserve rollback data, and require an explicit release approval before deployment or production writes.

**Current decision:** keep the IndexedDB workspace, outbox, snapshot, backup validator, and conflict preview isolated. Do not import application localStorage automatically, do not wire a sender, and do not modify the current application sync code until the gates above have individual implementation plans and tests. PR #30 remains a Draft engineering prototype, not a production-ready migration.

### 16. Cross-tab recovery snapshot verification — 2026-12-06

The isolated workspace adapter's read-only snapshot has now been exercised while a second browser tab concurrently commits 40 individual delete transactions. The test verifies that each record is represented either as a visible pre-delete record with no tombstone/delete operation, or as a tombstone paired with its matching pending delete operation; mixed per-record states fail the test.

On commit `5e884afc339f3ef8a3bc355e16a3a254db1d73fe`, the durable IndexedDB workflow completed successfully: **26/26 outbox unit tests, 24/24 workspace unit tests, 18/18 backup-validator tests, 15/15 conflict-preview tests, and 81/81 Playwright browser tests**. The Playwright suite included the cross-tab recovery snapshot scenario in Chromium, Firefox, and WebKit. All seven workflows attached to that PR commit completed successfully.

This is evidence for the isolated prototype and tested scenarios only. It does not establish browser quota/eviction recovery, crash injection at every write boundary, localStorage migration, a production sender, Supabase authorization, or application integration. Keep the current app writers and production Supabase configuration unchanged. PR #30 remains Draft and unmerged.
