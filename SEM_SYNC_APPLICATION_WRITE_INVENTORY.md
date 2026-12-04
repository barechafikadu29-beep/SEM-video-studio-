# SEM application write-path inventory and deletion gap

**Review date:** 2026-12-04  
**Reviewed branch HEAD:** `a4fd4218303e94bd86c53dd1d7adfe1e3cbebd28`  
**Scope:** static review of `test-online/SEM-Studio-Online/index.html`; no runtime or production changes.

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
