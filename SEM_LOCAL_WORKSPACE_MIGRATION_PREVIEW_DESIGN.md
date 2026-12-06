# SEM Local Workspace Migration Preview — Read-Only Design

**Status:** Design proposal; preview implementation not yet authorized by this document  
**Target:** `sem-indexeddb-outbox-adapter` development branch  
**Scope:** Inspect existing SEM browser workspace/backup data before any migration to the shared IndexedDB workspace  
**Safety:** Read-only only. No local writes, no Supabase/network calls, no data movement, no schema migration, and no production changes.

## 1. Purpose and boundary

The current SEM Studio development app stores its active workspace in browser `localStorage`, including the global legacy key `semStudioV1`, account-scoped keys `semStudioV1:<userId>`, and a per-account legacy archive key `semStudioV1:legacyArchive:<userId>`. The shared IndexedDB prototype stores workspace records, tombstones, and outbox operations separately.

Before moving any data, SEM needs a deterministic preview that answers:

- What workspace data is present, and which storage key did it come from?
- Which account, if any, can safely be associated with each source?
- Are record IDs valid, legacy, duplicated, or colliding across collections?
- Are records structurally valid for the current collection shape?
- Which local records match a caller-supplied cloud snapshot by stable identity?
- Which records require human review or export before any migration?

The preview must not decide ownership, overwrite records, generate replacement IDs, resolve conflicts, or migrate data.

## 2. Non-goals

The preview must not:

- Call Supabase, fetch cloud data, read authentication tokens, or make network requests.
- Write, delete, rename, or claim any localStorage or IndexedDB key.
- Enqueue outbox operations or create tombstones.
- Change record IDs, timestamps, field values, or account ownership.
- Treat a client-provided `user_id`, storage-key suffix, or IndexedDB `accountId` as server authorization.
- Merge local and cloud values or select a winning copy.
- Infer deletion from a missing row.
- Trigger sign-in, sign-out, publishing, or any cloud sync action.

Cloud matching is a pure comparison against an explicitly supplied, already available snapshot. The preview itself must not retrieve that snapshot.

## 3. Inputs

The pure preview function receives immutable snapshots as arguments:

1. `storageEntries`: explicit key/value pairs captured by a caller. Each value is the raw string read from localStorage. The preview function itself must not access browser globals.
2. `activeAccountId`: optional verified session user ID supplied by the caller. It is a comparison hint only.
3. `cloudSnapshot`: optional already-fetched arrays for `sem_scripts`, `sem_content_plans`, and `sem_media_assets`. If omitted, cloud-match status is `not_checked`.
4. `policyVersion`: a required literal version for the validation and ID-classification rules.

The input must be treated as untrusted. Reject non-JSON values, accessor-backed properties, symbol keys, sparse arrays, cyclic objects, non-finite numbers, and unexpected object prototypes. Do not invoke getters while validating.

## 4. Recognized storage keys and ownership classification

Recognize only these exact key patterns:

- `semStudioV1`: unclaimed legacy workspace unless a separately supplied ownership record proves otherwise.
- `semStudioV1:<accountId>`: account-scoped workspace candidate; the suffix is not proof of authenticated ownership.
- `semStudioV1:owner`: legacy owner marker; report its value as an unverified claim, never as authorization.
- `semStudioV1:legacyArchive:<accountId>`: archived legacy workspace candidate; account association is a local label, not proof of server ownership.
- Other keys: ignore by default and report only an aggregate count; never dump unrelated localStorage values.

Classification values:

- `unclaimed_legacy`: global legacy key without a verified owner binding.
- `account_scoped_candidate`: key suffix matches the supplied active account, but requires session-context confirmation by the caller.
- `other_account_candidate`: key suffix differs from the supplied active account; do not import into the active account.
- `archived_candidate`: legacy archive key; preserve as a separate source.
- `ownership_ambiguous`: conflicting owner marker, malformed key, or insufficient evidence.
- `not_applicable`: no account claim exists.

Never automatically copy an unclaimed or other-account candidate into the active workspace.

## 5. Collection and record validation

Recognized collections are:

| Collection | Current local collection | Cloud table |
|---|---|---|
| Episodes/scripts | `episodes` | `sem_scripts` |
| Plans | `plans` | `sem_content_plans` |
| Media | `media` | `sem_media_assets` |

Each workspace must contain arrays for all three collections. Missing collections are reported as missing; the preview must not silently replace them with empty arrays.

Each record must be a plain JSON object. Validate required fields and type constraints without mutating the input. Preserve unknown fields in the report as a warning, not as permission to migrate them. Distinguish:
- `valid`
- `valid_with_unknown_fields`
- `missing_required_fields`
- `invalid_field_type`
- `invalid_record_shape`
- `invalid_collection_shape`
- `unparseable_json`

Validation must be versioned. The initial policy should reflect the actual current app fields, not assume the database schema from a prototype:
- Episodes: `id`, `title`, `category`, `language`, `format`, `status`, `body`, `created`.
- Plans: `id`, `title`, `date`, `platform`, `language`; optional `status`, `notes`.
- Media: `id`, `title`, `url`, `language`, `type`; optional `notes`.

Do not treat optional fields as required. Report null, empty, and missing distinctly where the schema permits them.

## 6. Deterministic ID analysis

Do not generate or normalize IDs in preview mode.

For every record, report:
- Original ID value and type.
- ID classification: `uuid`, `legacy_sem_id`, `legacy_timestamp_id`, `missing`, `malformed`, or `other_string`.
- Duplicate group, if any.
- Collision scope: same collection, cross-collection, or cross-source.
- Whether a stable mapping would require human review.

The initial known legacy patterns include `SEM001`, `ep<timestamp>`, `p<timestamp>`, and `m<timestamp>`, but classification must not assume these IDs are globally unique. Timestamp-derived IDs can collide across tabs or devices. Preserve original case and bytes in the report.

Duplicate detection must be deterministic and use exact string equality. Do not silently deduplicate. UUID comparison may be case-insensitive for diagnostic grouping, but the original string must remain visible in the report.

## 7. Local/cloud matching

When a cloud snapshot is supplied, compare only by a valid stable UUID and collection mapping. Report:
- `local_only`
- `cloud_only`
- `same_id_same_payload`
- `same_id_different_payload`
- `invalid_identity`
- `not_checked`

Payload comparison must use a documented canonical JSON representation that sorts object keys, preserves array order, and distinguishes missing from explicit null. Exclude only fields explicitly declared server-managed by the policy version; do not broadly ignore timestamps or ownership fields.

A same-ID/different-payload result is a conflict candidate, not a merge instruction. Never prefer local or cloud automatically. A cloud-only row is not a local delete instruction; a local-only row is not proof that it should be uploaded.

## 8. Preview report

The report should be deterministic for identical inputs and policy version. It should contain:

- `policyVersion`
- source key names and byte/character counts (not unrelated raw storage values)
- source ownership classification and reasons
- collection totals and validation totals
- per-record source, collection, ID classification, validation result, duplicate/collision references, and cloud-match result
- warnings and blocking issues
- a final `migrationReadiness` value: `blocked`, `review_required`, or `preview_only`

Readiness rules:
- `blocked` for unparseable workspace JSON, invalid collection shape, ambiguous account ownership, or malformed identity collisions that prevent safe mapping.
- `review_required` for legacy IDs, duplicate IDs, same-ID/different-payload matches, unknown fields, or cross-account candidates.
- `preview_only` only when all included sources are structurally valid, identity-safe, and account scope is unambiguous. This still does not authorize migration.

The UI must clearly state: **Preview only — no data has been moved or changed.**

## 9. Required tests

Pure unit tests:
1. Identical inputs produce byte-for-byte equivalent reports.
2. Unparseable JSON is reported without throwing or mutating inputs.
3. Missing and malformed collection arrays are distinguished.
4. Missing, null, empty, and wrong-type fields are distinguished.
5. Duplicate IDs within one collection are reported.
6. Cross-collection and cross-source ID collisions are reported.
7. Legacy IDs are classified but never rewritten.
8. Case variants of UUIDs are flagged as potential identity collisions while preserving originals.
9. Owner marker conflicts produce `ownership_ambiguous`.
10. Global legacy data is never silently assigned to the active account.
11. Other-account keys are never included in the active account's migration candidate.
12. Unknown fields are reported and preserved in preview output.
13. Canonical payload comparison distinguishes missing from null and preserves array order.
14. Same-ID/different-payload is reported as a conflict, never auto-merged.
15. Omitted cloud snapshot yields `not_checked`, not an empty cloud.
16. Accessor-backed values, sparse arrays, symbols, cycles, and non-finite numbers are rejected without invoking getters.
17. Preview does not call storage APIs, Supabase, fetch, or any network interface.
18. Freeze input objects and verify the preview does not mutate them.

Browser harness tests:
1. Capture only the recognized SEM keys and pass snapshots to the pure preview.
2. Verify every localStorage value is unchanged before and after preview.
3. Verify IndexedDB databases, stores, and records are unchanged.
4. Verify no network requests are issued.
5. Verify account A and account B source candidates are displayed separately.
6. Verify report is usable when cloud snapshot is unavailable.
7. Verify large workspaces are bounded and the UI reports truncation rather than silently omitting records.

## 10. Future migration gates (separate authorization)

A later migration proposal must define:
- a deterministic, reviewable legacy-ID mapping table;
- collision resolution requiring explicit user choice;
- verified account binding at migration time;
- backup export and restore rehearsal;
- atomic IndexedDB writes for workspace records and required metadata;
- rollback and recovery behavior for quota errors, transaction abort, browser closure, and blocked upgrades;
- post-migration read-only comparison before any legacy source is archived;
- a single authoritative application storage path;
- no simultaneous localStorage and IndexedDB writers.

Migration itself must be a separate, explicit operation with a user-visible dry-run report and confirmation. It must never be part of sign-in, startup, or preview rendering.

## 11. Decision

Implement the pure deterministic preview and its tests first, in isolation. Do not modify the active application storage path. Do not add any Supabase calls or outbox sender. Keep PR #30 Draft and unmerged until the broader server, migration, conflict-resolution, and security release gates are independently satisfied.


## 12. Additional capture-order hazards confirmed in the current app

A focused review of `activateUserStorage()`, `startAuth()`, and `loadCloud()` in `test-online/SEM-Studio-Online/index.html` adds two important requirements to the preview implementation:

1. **Capture before cloud reconciliation.** On a changed signed-in account, `startAuth()` activates account storage and then calls `loadCloud()`. The cloud loader merges remote rows first, keeps local rows only for IDs absent remotely, and persists that merged workspace. Therefore, any same-ID local/cloud conflict can be overwritten in the active localStorage copy before a preview launched after startup sees it. A future migration preview must capture recognized raw storage entries before this merge path runs, or use a previously exported immutable source snapshot.
2. **Preserve malformed scoped source bytes.** If an account-scoped key exists but contains invalid JSON, the current activation path falls back to sample data in memory. The subsequent cloud-load path can persist the merged result back to the same scoped key. A future capture/repair flow must retain the original raw string before startup can replace it; it must not interpret the fallback sample as the original workspace.

The current unclaimed-legacy prompt also moves an unclaimed source into an account-specific archive and removes the global legacy key when the user declines import. That archive must be inventoried as a separate source, and its key suffix must remain an unverified local association rather than proof of account ownership.

These are preview-order and preservation requirements only. This document does not authorize changes to sign-in, startup, legacy claiming, or cloud reconciliation.


## Implementation status update (2026-12-06)

The first isolated implementation is now present:

- \`test-online/SEM-Studio-Online/sync-migration-preview.cjs\` — pure preview function with no browser storage, IndexedDB, authentication, Supabase, or network dependencies.
- \`teacher-assistant-mvp/sem-sync-migration-preview.test.cjs\` — 26 deterministic unit tests.
- \`.github/workflows/check-sem-migration-preview.yml\` — dedicated Node 22 workflow.

The preview reports recognized global, account-scoped, owner-marker, and archived workspace keys; unrecognized key count without exposing their values; collection/record validation; missing, null, and empty required fields; legacy/malformed IDs; exact duplicate IDs and case-insensitive UUID collisions; optional cloud snapshot matches; and a read-only side-effect declaration.

Latest verified implementation commit: \`b9199aa83f8b079b8c92c130075e917b9d6a1442\`.

Dedicated workflow run [47618881909](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47618881909) completed successfully: **26 tests passed, 0 failed**.

This is a pure-module unit-test milestone only. The preview is not wired into the app UI and has not inspected any actual user's browser storage or live cloud data. The browser-level non-mutation harness, app integration review, and any migration execution remain future work. No records were read from a user's device, copied, migrated, deleted, or changed. PR #30 remains Draft and unmerged.
