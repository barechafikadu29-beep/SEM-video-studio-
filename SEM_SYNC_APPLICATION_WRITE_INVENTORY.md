# SEM application write-path inventory and deletion gap

**Review date:** 2026-12-05  
**Reviewed application source at branch HEAD:** `216b1efc033316f735b89e5cd5c054649376e283`  
**Scope:** static review of `test-online/SEM-Studio-Online/index.html` and the isolated IndexedDB adapter; no runtime or production changes.

## 1. Current direct cloud writers

| Collection | Local mutation entry points | Cloud operation | Current behavior |
|---|---|---|---|
| `sem_scripts` | `saveEpisode()`, `setStatus()`, `submitLatest()`, shared `save()` | `upsert(..., { onConflict: 'id' })` | Every sync sends the full local episode collection as upserts |
| `sem_content_plans` | `addPlan()`, `removePlan()`, shared `save()` | Full-collection upsert plus per-record delete | Delete is separate from the normal sync batch |
| `sem_media_assets` | `addMedia()`, shared `save()` | `upsert(..., { onConflict: 'id' })` | Every sync sends the full local media collection as upserts |
| `sem_approval_items` | No current direct writer found in this app file | None found | Table is not part of this app's current direct sync path |

Relevant implementation locations in the reviewed file:
- `save()` and `syncCurrentData()`: around lines 51–82.
- `loadCloud()` and its remote-first merge: around lines 85–103.
- `saveEpisode()`, `addPlan()`, `removePlan()`, `addMedia()`, and `setStatus()`: around lines 149–171.

The current mapper explicitly supplies `user_id` from the active authenticated user for script, plan, and media upserts. This is useful client metadata, not authorization evidence; server-side RLS and ownership checks remain authoritative. The direct plan delete filters by both record `id` and `user_id`.

## 2. Confirmed deletion reliability gap

`removePlan(id)` currently:
1. Removes the plan from in-memory state.
2. Writes the reduced workspace to account-scoped localStorage.
3. Renders the reduced plan list.
4. If signed in and the ID is a UUID, sends a direct Supabase delete.
5. If the cloud delete fails, reports the failure to the user but does not persist a retryable deletion operation.

The cloud-load merge is remote-first: it inserts remote rows, then only adds local rows whose IDs are not already present remotely. Consequently, if a cloud delete fails and the user later reloads or re-authenticates, the still-existing remote plan can be merged back into the workspace.

**Risk:** a user can believe a plan was removed locally, receive an error, and later see that plan return from the cloud. The current path has no durable tombstone/outbox operation to guarantee retry.

This is a confirmed design gap from static code inspection, not a claim that a production data-loss incident occurred.

## 3. Other scope observations

- The normal sync is a collection snapshot upsert, not a per-record operation log.
- No script or media deletion call was found in the reviewed app file; their deletion semantics are therefore not implemented in this path.
- Status changes to scripts are represented by another upsert of the script row.
- The IndexedDB outbox adapter is not connected to these app writers.
- The current sync schema has no demonstrated server revision/CAS or tombstone columns. Do not infer concurrency safety from the client session fence.
- A client-supplied `user_id` must never be trusted as proof of ownership. The server must derive ownership from the authenticated principal and enforce it independently.

## 4. Required design before outbox integration

1. Represent every mutation as a durable operation, including deletes; do not infer deletion from an absent row in a collection snapshot.
2. Persist the delete operation locally before reporting it as safely queued.
3. Keep deletion tombstones until the server acknowledges the exact operation and expected revision.
4. Ensure retry/replay is idempotent and a stale upsert cannot resurrect a deleted record.
5. Keep the current direct writer and new outbox writer from operating concurrently during cutover; define one authoritative writer at a time.
6. Add browser tests for failed delete, reload while offline, reconnect/retry, duplicate delivery, account switch during delete, and tombstone anti-resurrection.
7. Validate the actual table schema, ownership policies, JWT/PostgREST behavior, grants, and migration/backfill in a disposable Supabase environment before any live change.

## 5. Decision and safety boundary

**Decision: do not connect the IndexedDB outbox to the app yet.** First design and test durable delete handling and the single-writer cutover. Keep PR #30 Draft and unmerged.

This review did not change live Supabase schemas, policies, grants, functions, data, or configuration. It did not deploy or publish anything. Any production migration, permission change, merge, or deployment requires separate explicit approval.


## 6. Same-ID local/cloud conflict risk (expanded review, 2026-12-04)

The current `loadCloud()` merge is remote-first by ID: it inserts each remote row into a map, then adds a local row only when that ID is absent remotely. Therefore a local edit that has not reached the server can be overwritten by an older remote version of the same record during reload/re-authentication. The existing reload-preservation browser scenario uses a new local ID with an empty mock cloud response; it does not exercise a same-ID conflict. The existing failed-upsert scenario verifies the local workspace remains in account-scoped storage during sign-out, but does not prove a later cloud reload preserves that same-ID edit.

**Risk:** a failed or interrupted update to an existing script, plan, or media item may be silently replaced by the older cloud row on the next cloud load. This is distinct from the failed-delete resurrection gap above.

**Required design before outbox integration:** maintain explicit durable per-record dirty/operation state and a server revision baseline; merge by operation/revision rather than ID presence; surface a conflict when both local and remote have changed from the same baseline; never resolve concurrent edits by blindly preferring local or remote. Add cross-browser tests for same-ID local edits, failed upsert, reload, cloud reconnect, remote concurrent update, and account switch. Until this is implemented, the current collection-snapshot sync must be treated as having no safe conflict-resolution guarantee.

## 7. Current app payload mapping (reviewed at HEAD e0487618)

The current mapper in `syncCurrentData()` emits a complete column object for each currently synced table:

- Scripts: `id`, `user_id`, `title`, `category`, `language`, `format`, `script_text`, `status`, `updated_at`.
- Plans: `id`, `user_id`, `title`, `platform`, `language`, `planned_date`, `status`, `notes`.
- Media: `id`, `user_id`, `title`, `media_type`, `language`, `file_url`, `notes`.

Nullable/defaulted values are explicitly normalized in the mapper (for example `category || null`, `language || 'English'`, `notes || ''`). Thus the app's ordinary collection snapshot is intended as a full row, not a patch. However, backup import accepts object-shaped rows without validating all required per-table fields, so malformed/older imported rows can still produce incomplete or defaulted snapshots. Before future RPC integration, validate and normalize imported legacy rows against the exact table schema and add field-preservation tests for every collection. Server-managed `created_at` remains excluded; `updated_at` is supplied for scripts by the client and should be reviewed as server-managed metadata before a future endpoint is designed.


## 8. Offline-delete recovery design follow-up (2026-12-05)

The detailed lifecycle and storage decision are now recorded in [SEM_OFFLINE_DELETE_RECOVERY_DESIGN.md](SEM_OFFLINE_DELETE_RECOVERY_DESIGN.md). The critical refinement is that a durable outbox delete is necessary but not sufficient:

- A local tombstone must be committed before the delete is represented as safely queued.
- The tombstone must remain authoritative after the outbox operation is acknowledged; acknowledgement alone does not close the stale-local-snapshot resurrection window.
- Startup and cloud-load paths must apply tombstones before rendering, merging, or constructing full-collection upsert payloads.
- The preferred local design is to place workspace state, tombstones, and outbox operations in one IndexedDB database so delete intent, tombstone, and operation can be committed in one transaction.
- The current localStorage workspace and separate IndexedDB outbox cannot provide that atomicity. A write-ahead alternative is possible only with a tested recovery protocol and a tombstone lifecycle independent of the queue row.

The existing adapter's delete persistence test proves only that a queued delete operation survives close/reopen. It does not prove that the application hides the record after reload, blocks stale remote rows, or retains a tombstone after acknowledgement. Those remain unimplemented acceptance gates.

**Next implementation boundary:** prototype the shared IndexedDB workspace/tombstone/outbox transaction in isolation, with upgrade-from-version-1, crash/reload, quota/abort, account-partition and anti-resurrection tests. Do not change the active app writers or connect a sender to Supabase during this work.


## 9. Shared-workspace prototype and cross-browser verification update (2026-12-06)

The isolated shared IndexedDB workspace/tombstone/outbox prototype described in `SEM_OFFLINE_DELETE_RECOVERY_DESIGN.md` has now been implemented far enough to expose atomic local delete, durable tombstone, pending delete operation, and a read-only recovery snapshot. The snapshot reads records, tombstones, and operations in one readonly transaction. A two-tab browser test races 40 deletes against a recovery snapshot and rejects partial per-record states.

The Playwright workflow completed **81 passed** across Chromium, Firefox, and WebKit on commit `847f356e9c1c4f36bc49a4856c7581508f5df8bc`; the new cross-tab snapshot test passed in each engine. All five PR workflows passed on that exact commit.

This closes the earlier prototype-only task to demonstrate a shared local transaction and cross-tab snapshot test for the tested scenarios. It does **not** close application integration, localStorage migration, deterministic legacy-ID mapping, quota/crash recovery, revision-aware cloud reconciliation, or server receipt integration.

**Next safe work:** specify and test a deterministic migration preview for existing localStorage rows and legacy IDs, without moving or rewriting user data. The preview must report duplicate/colliding IDs, malformed rows, account ownership ambiguity, and cloud/local matches; it must not make changes or call Supabase.


## 10. Migration-preview implementation and current integration gate (2026-12-06)

The deterministic local-workspace migration preview is now implemented as an isolated, pure function in `test-online/SEM-Studio-Online/sync-migration-preview.cjs`. It accepts caller-supplied storage entries and optional cloud snapshots; it does not access browser storage, IndexedDB, authentication, Supabase, or the network itself. It classifies legacy/global, account-scoped, other-account, archived, and ambiguous ownership; validates supported collections and record shapes; reports legacy/malformed/duplicate identities; and compares local/cloud rows without changing them.

Verification on PR #30 head `5e884afc339f3ef8a3bc355e16a3a254db1d73fe`:

- Unit workflow [47619852703](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619852703): **30/30 passed**, including account A/account B/archive source separation and ambiguous ownership when no active account is supplied.
- Chromium migration-preview browser-safety workflow [47619856722](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619856722): passed. It seeds synthetic localStorage and IndexedDB fixtures, verifies the preview module does not read either browser store, verifies no writes occur, and checks that both snapshots remain unchanged.
- The remaining six workflow checks on that head also passed: outbox core [47619856753](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619856753), conflict resolution [47619856880](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619856880), session fence [47619856743](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619856743), disposable PostgreSQL contract [47619856755](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619856755), durable IndexedDB outbox [47619856776](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619856776), and local migration preview [47619856822](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47619856822).

**Important boundary:** this is a preview engine and test harness, not a browser migration UI. No actual user localStorage or IndexedDB was read, copied, changed, or migrated. The preview has not been integrated into the active application.

### Active application findings re-confirmed at the same PR head

Static inspection of `test-online/SEM-Studio-Online/index.html` confirms that the running prototype still:

1. Stores the active workspace in account-scoped localStorage after sign-in.
2. Sends collection-wide direct Supabase upserts from `syncCurrentData()`.
3. Uses a remote-first ID merge in `loadCloud()`.
4. Sends plan deletion directly, without a durable tombstone/retry operation.
5. Does not use the IndexedDB outbox or migration-preview module in its application data path.

The existing session fence protects client-side account transitions but does not solve same-record concurrent edits, durable delete recovery, server-side authorization, or already-dispatched request cancellation. The mock-based browser tests are not real Supabase JWT/PostgREST/RLS validation.

### Updated release gates

Before any application integration proposal:

- Design a deterministic legacy-ID mapping and a reviewed migration UI that displays ownership ambiguity, duplicate IDs, malformed rows, local/cloud matches, and expected actions.
- Add same-ID dirty-local versus unchanged/changed remote regression coverage; do not silently prefer either side.
- Add failed-delete → reload → reconnect → retry → stale-snapshot anti-resurrection tests.
- Define and test one authoritative write path and a reversible cutover; never run the direct collection writer and an outbox sender concurrently.
- Validate actual table schemas, RLS policies, grants, authenticated JWT/PostgREST behavior, server-side ownership derivation, idempotency receipts, revision/CAS and tombstone semantics in a disposable Supabase project.
- Test quota/abort, interrupted migration, backup/restore and multi-tab recovery before moving existing browser data.
- Keep all changes isolated until the owner explicitly authorizes any production migration, permission change, merge or deployment.

**Current decision remains:** PR #30 is Draft and unmerged; outbox and migration preview remain disconnected from the active application. No live data or production Supabase configuration has been changed.
