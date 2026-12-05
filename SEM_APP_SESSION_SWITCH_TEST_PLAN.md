# SEM Studio Application Session-Switch Integration Test Plan

**Status:** session-fence integration is wired into the development-branch app; expanded cross-browser lifecycle suite passed 39/39 tests. This is not production approval.
**Target:** `test-online/SEM-Studio-Online/index.html`.
**Purpose:** prevent delayed reads, writes, deletes, and error callbacks from crossing account boundaries during sign-out or account replacement.

## 1. Current implementation

- The browser app loads `sync-session-fence.cjs` and creates a session fence bound to authenticated user ID and generation.
- `syncCurrentData()` captures the user and local storage key before building its immutable snapshot; remote upserts run through the fence.
- `loadCloud()` captures its session and storage key; it checks the generation before merging remote data into the in-memory workspace or local storage.
- Sign-out pauses the fence, drains tracked work, then calls Supabase sign-out and resets the active storage key.
- Sign-in/session restoration pauses and drains the prior account before activating a different verified user.
- Cloud plan deletion is also tracked by the fence and includes an explicit `user_id` filter.
- Cloud-load error reporting is bound to the originating session token so a stale Account A error cannot replace Account B's UI status.
- External Supabase `SIGNED_IN` and `SIGNED_OUT` events are observed; session transitions are serialized separately from cloud loading so a pending old-account read does not block a new account transition.
- Offline edits are retained in account-scoped localStorage; sync is skipped while `navigator.onLine` is false and retried on the browser's `online` event. A coalesced retry flag preserves a save requested while another sync is in flight.
- Local workspace keys remain account-scoped (`semStudioV1:<user-id>`).
- The IndexedDB outbox remains **disconnected** from the app's current direct Supabase sync path.
- The fence is a client workflow safeguard, not authorization. Supabase RLS and server-side ownership checks remain authoritative. It cannot cancel an HTTP request already dispatched; the app drains tracked work before changing sessions.

## 2. Cross-browser test evidence

- GitHub Actions run [47311108032](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47311108032) passed 18/18 Playwright tests across Chromium, Firefox and WebKit. This included:
  - sign-out waiting for delayed cloud reads and discarding the old response;
  - sign-out waiting for an in-flight upsert before changing the auth session;
  - the existing IndexedDB browser tests.
- The session-fence unit workflow passed 5/5 tests in [run 47311108031](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47311108031).
- Additional tests now cover account A-to-B activation, sign-out during a pending cloud delete, and stale Account A errors. An initial run exposed two test-harness/assertion defects; those were corrected. The expanded cross-browser run [47313811930](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47313811930) completed successfully with **39/39 Playwright tests passed** across Chromium, Firefox and WebKit. This includes nine app lifecycle scenarios per browser, plus the IndexedDB browser scenarios. Later auth-listener work exposed a regression in the older account-switch tests: serializing the entire `startAuth()` promise also serialized the old account's cloud load, blocking a new session transition. That implementation was replaced with a transition-only queue; the corrected authentication, offline recovery, and coalesced-save changes passed GitHub Actions run [47323557375](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47323557375): **23/23 IndexedDB unit tests** and **63/63 Playwright browser tests** across Chromium, Firefox and WebKit. The 63 browser tests represent 21 scenarios per engine, including external Supabase sign-in/sign-out reconciliation, sign-in queued behind a pending sign-out, reload recovery, offline edits followed by reconnect, and a second edit coalesced into a follow-up upload. The authentication flow fetches the latest session only after a pending sign-out settles. Session-fence and outbox-core workflows also completed successfully on this commit (runs [47323557362](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47323557362) and [47323557871](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47323557871)). Session-fence unit tests passed **5/5** in [run 47313812017](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47313812017), and the outbox-core workflow passed **14/14** in [run 47313812277](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47313812277).

## 3. Remaining integration test matrix

| Scenario | Status |
|---|---|
| Sign-out during upsert | Passed in run 47311108032 |
| Delayed A cloud read during sign-out | Passed in run 47311108032 |
| Switch A to B during upsert | Passed in run 47313811930 (Chromium, Firefox, WebKit) |
| A-to-B activation after delayed A reads | Passed in run 47312955561 (Chromium, Firefox, WebKit) |
| Delayed A upsert completion cannot update B UI | Partially covered by sign-out/upsert test; B-specific case remains |
| Save while transition drains | Passed in run 47313811930 (Chromium, Firefox, WebKit) |
| A-to-B-to-A workspace round trip restores each account's local data without mixing | Passed in run 47317867761 (Chromium, Firefox, WebKit) |
| Failed request during drain preserves A's local unsynced workspace | Passed in run 47313811930 (Chromium, Firefox, WebKit) |
| Double sign-out during pending work issues one Supabase sign-out | Passed in run 47313811930 (Chromium, Firefox, WebKit) |
| Sign-in while sign-out pending | Passed in run 47323557375 (Chromium, Firefox, WebKit) |
| External Supabase SIGNED_IN account change | Passed in run 47323557375 (Chromium, Firefox, WebKit) |
| External Supabase SIGNED_OUT | Passed in run 47323557375 (Chromium, Firefox, WebKit) |
| Browser reload during pending upload | Passed in run 47323557375 (Chromium, Firefox, WebKit) |
| Offline edit then reconnect and sync | Passed in run 47323557375 (Chromium, Firefox, WebKit) |
| Second edit during active sync is coalesced into follow-up upload | Passed in run 47323557375 (Chromium, Firefox, WebKit) |
| Sign-out during cloud plan delete | Passed in run 47312955561 (Chromium, Firefox, WebKit) |
| Stale Account A load error cannot overwrite B UI | Passed in run 47312955561 (Chromium, Firefox, WebKit) |

## 4. Harness requirements

- Playwright uses a mocked Supabase client and deferred promises; tests do not call the live project.
- Account A/B tests use distinct sentinel values and inspect both in-memory state and account-scoped localStorage.
- Test call order must remain pause -> drain -> signOut -> activate -> load.
- Test both successful and rejected pending requests.
- Test the case where an already-dispatched HTTP request cannot be cancelled. The policy is drain-before-session-change, not a claim that a local token cancels server work.

## 5. Release gates

- All required lifecycle scenarios must pass deterministically in Chromium, Firefox and WebKit.
- The app-level session-fence changes need review before production use.
- The IndexedDB outbox remains disconnected until lifecycle and server-side contract tests pass.
- Server ownership, cross-account isolation, idempotency receipts, atomic compare-and-swap, concurrency, replay and tombstone behavior must be implemented and tested in a disposable database.
- No live Supabase schema, grants, policies, functions, data or production configuration may be changed without separate explicit approval.
- No merge or deployment is authorized by these tests.

**Current decision:** keep PR #30 Draft and unmerged. Continue app lifecycle testing and server-contract validation before any production integration.


## 6. Legacy-ID reconciliation regression (2026-12-04)

The development app normalizes legacy IDs in the live workspace before constructing the immutable cloud-sync snapshot. The Playwright regression now inserts legacy IDs into all three collections currently included in the direct sync path (episodes/scripts, content plans, and media assets), awaits the actual save promise and cloud-sync completion, then verifies each live-memory UUID matches its account-scoped localStorage UUID.

Verified on HEAD `bfa9031459f1fd50bdd80e7c1fff49bc0348dc13`:
- IndexedDB unit and Chromium/Firefox/WebKit browser tests: [47375869912](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375869912)
- Outbox core: [47375870094](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375870094)
- Session fence: [47375869852](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375869852)
- Disposable PostgreSQL 17 contract/concurrency tests: [47375870011](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375870011)

This is mocked-Supabase browser-test evidence only. It does not establish real Supabase JWT/PostgREST integration, production schema migration/backfill, or readiness to connect the IndexedDB outbox.


## 7. Same-record dirty-local versus remote conflict (new release gate, 2026-12-04)

The current `loadCloud()` merge is remote-first for matching record IDs. A local edit to an existing row that did not reach the server can therefore be replaced by the stale remote row on reload/re-authentication. Existing reload coverage tests a newly added local ID against an empty cloud response, so it does not cover this conflict.

Required browser scenarios before outbox integration:
1. Start with a server row and local row sharing the same ID and baseline revision.
2. Edit one local field, fail or interrupt the upload, reload, then return the unchanged remote row; the local dirty edit must remain recoverable.
3. Repeat with the server row independently changed from the same baseline; the client must preserve both versions or present an explicit conflict, not silently overwrite either side.
4. Reconnect and retry the exact pending operation; verify idempotent acknowledgement and revision advancement.
5. Switch A-to-B while A has a dirty row and queued delete; neither operation nor content may be visible to or claimed by B.

The intended solution requires durable per-record dirty/operation state and a server revision baseline. Do not fix this by globally preferring local or remote rows: either choice can overwrite a legitimate concurrent edit. No production code or sync path was changed for this finding.
