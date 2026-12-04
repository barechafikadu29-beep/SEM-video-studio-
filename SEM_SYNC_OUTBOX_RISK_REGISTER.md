# SEM Sync Outbox Risk Register

**Scope:** isolated IndexedDB outbox prototype on `sem-indexeddb-outbox-adapter`.
**Status:** engineering review; not production approval.
**Last reviewed:** 2026-12-04.
**Boundary:** no live Supabase changes, app integration, deployment, or public publishing.

## Verification evidence

GitHub Actions run #50 on commit `be3edd21e95988c481dedfa9c76b13d878d74b96` completed successfully:
- **14/14 unit tests passed**, including the 2 MiB payload ceiling.
- Browser-only bundle build and Chromium installation passed.
- **4/4 real-browser Playwright tests passed**: two-tab claim contention; closed-tab lease expiry/reclaim with stale-ack rejection; page-reload persistence without duplicate enqueue; and blocked version-upgrade recovery after a legacy connection closes.
- Earlier runs exposed and helped correct a test-import issue and an incorrect blocked-upgrade test setup; the final run covers the corrected scenario.
- The payload size guard and a boundary test were added, and the workflow path filters now include the pure core module so core changes trigger CI.

GitHub Actions run #57 on commit `9ff137b7ab13c4f62542d3cf0f7277a67c301cfa` completed successfully:
- **14/14 unit tests passed**.
- **12/12 real-browser Playwright tests passed**: the four existing scenarios ran successfully in each of Chromium, Firefox and WebKit.
- Browser installation and browser-only bundle build passed.

GitHub Actions run #60 on commit `a83f3d8714074ab07d9a4fa54c7e05b336d16bea` completed successfully:
- **15/15 unit tests passed**, including a new regression test for cyclic/corrupted IndexedDB payloads and safe immutable snapshots.
- **12/12 real-browser tests passed** across Chromium, Firefox and WebKit.

GitHub Actions run #63 on commit `e1c0591d1d2dc2fcffae315406ca6017559784c2` completed successfully:
- **16/16 unit tests passed**, including forward/backward client-clock jump behavior.
- **12/12 real-browser tests passed** across Chromium, Firefox and WebKit.

GitHub Actions run #66 on commit `33f90a82e26747a94982aba9e81781067043e4b6` completed successfully:
- **17/17 unit tests passed**, including simulated IndexedDB open failure followed by successful retry.
- **12/12 real-browser tests passed** across Chromium, Firefox and WebKit.

GitHub Actions run #71 on commit `c17119c6e45edd0cc22408501feed4d578306961` completed successfully:
- **18/18 unit tests passed**, including a regression test confirming that an IndexedDB transaction-startup exception rejects promptly rather than leaving the caller pending.
- **12/12 real-browser tests passed** across Chromium, Firefox and WebKit.
- The transaction-startup test uses a simulated `database.transaction()` exception. It does not yet test a real transaction abort after creation; quota exhaustion and storage eviction also remain unverified.

GitHub Actions run #79 on commit `f0e103718860de823f1c9244539bd1dee1626442` completed successfully:
- **19/19 unit tests passed**, including a regression test confirming that an IndexedDB transaction abort after startup rejects the caller.
- **12/12 real-browser Playwright tests passed** across Chromium, Firefox and WebKit.
- Browser installation, browser-only bundle build, unit tests and all browser tests passed.
- The abort test asserts prompt rejection with an Error; it does not yet validate preservation of the browser's exact DOMException name/message. Quota exhaustion, actual storage eviction/private mode and malformed-record cases beyond current coverage remain unverified.

GitHub Actions run #81 on commit `7cb65769d8f931ac78be63c0efa20841053cead7` **failed**:
- Browser-only bundle build and installation of Chromium, Firefox and WebKit passed.
- **19/20 unit tests passed**. The new quota-style write-failure test exposed that the transaction `onerror` handler preferred the transaction's generic error over the initiating write error.
- The browser test step was skipped because the unit step failed.
- A follow-up code change on commit `8ce80cba4b9f5d5df765f64de1e864b9fc2d1124` prioritized the recorded failure over `tx.error`, but GitHub Actions run #84 repeated the same 19/20 failure, showing that the initial change was insufficient. A second code change on commit `f0bb0315dac7770c6f94e7b54e8116820187b83d` now catches synchronous `add()` failures, attaches an `add` request error handler, and checks the bubbling request error on the transaction event. This second fix is **not yet verified by CI**. The injected test is a failure-injection test; it does not establish that a real browser/device has exhausted its storage quota.

A green run establishes only the behavior exercised by those tests. It does not prove production security, server transaction correctness, or resilience to every storage failure.

## Risks and required controls

| ID | Risk | Severity before mitigation | Required control / acceptance evidence |
|---|---|---|---|
| R1 | Client-supplied `accountId` mistaken for authorization | Critical | Server derives owner from authenticated session (e.g. `auth.uid()`); ignore client owner claims; verify ownership on every mutation; test cross-account attempts in disposable DB. |
| R2 | XSS or local browser-profile access reads/modifies IndexedDB | High | Never store credentials, session tokens, or secrets; treat all queue contents as untrusted; strict schema validation and output encoding; CSP and dependency review; document shared-device exposure. |
| R3 | Duplicate/reordered writes after timeout, retry, or lease expiry | High | Server-side unique idempotency receipt and atomic mutation+receipt transaction; bind operation key to immutable request fingerprint; test concurrent duplicate requests and lost responses. |
| R4 | Local lease clock jumps forward/backward | Medium–High | Treat leases as a local worker coordination hint only; server revision/CAS/idempotency is authoritative; add fake-clock tests for forward/backward jumps and malformed timestamps. |
| R5 | IndexedDB eviction, user clearing data, private mode, quota exhaustion, corruption | High for unsynced work | Surface unsynced status and export/retry guidance; catch quota/abort/open failures; request persistent storage only where justified; never promise offline queue is permanent. |
| R6 | Browser upgrades/versionchange/blocked connections | Medium | Test upgrade with two open tabs, close/reopen lifecycle and blocked-upgrade recovery across Chromium, Firefox and WebKit. |
| R7 | Malformed or stale acknowledgement deletes valid work | High | Keep strict response validation; verify server receipt and revision; add tests for missing/extra/mistyped fields, stale response, replay and delete/upsert mismatches. |
| R8 | Poisoned or oversized payload exhausts storage or attacks server | High | Client core now rejects serialized upsert payloads above 2 MiB and validates JSON-only values/depth; server must independently enforce stricter per-record schema, field and size limits; test boundary sizes and invalid types. |
| R9 | Old client sends operations after logout/account switch | High | The current direct-sync app now fences session-bound reads, upserts and plan deletes; it pauses and drains tracked work before sign-out or a different account activates. The IndexedDB outbox remains disconnected and must independently bind queue scope to a verified session before any integration. Server always authorizes from the authenticated session; define logout retention/purge UX. |
| R10 | CI gives false confidence from one browser and small test set | Medium | Add Firefox/WebKit, failure-injection, upgrade, quota and reload/close scenarios; pin dependencies and review dependency changes. |
| R11 | Existing SEM Supabase tables have broader SQL grants than their RLS policies require | High | Read-only catalog check on 2026-12-04 found `anon` and `authenticated` grants including CRUD plus `TRUNCATE`, `TRIGGER`, `REFERENCES` and `MAINTAIN` on all four SEM tables. All four RLS policies currently target `authenticated` and constrain rows with `auth.uid() = user_id`; that does not make broad grants least-privilege, and RLS does not protect `TRUNCATE`. Review and stage explicit least-privilege grants/revokes with rollback and re-test anon/authenticated paths before enabling new sync RPCs. No grant changes have been applied. |
| R12 | Default privileges may expose newly created public RPC functions to anon/authenticated | High | Read-only catalog check on 2026-12-04 found default EXECUTE grants for `anon` and `authenticated` on new public functions (for both `postgres` and `supabase_admin` grantors). The public schema currently has no functions, so this is a future-exposure risk rather than an existing callable public RPC. Any future sync RPC must explicitly revoke unintended EXECUTE from `PUBLIC`/`anon`, grant only intended roles, pin `search_path` for any SECURITY DEFINER function, derive owner from `auth.uid()`, and pass anon/authenticated authorization tests. No functions or default privileges were changed. |

## Disposable server-contract prototype evidence (2026-12-04)

The PostgreSQL 16 prototype baseline, including foreign keys to simulated `auth.users` rows, passed sequential and concurrent contract checks in [run 47331659529](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47331659529). The workflow has since been upgraded to PostgreSQL 17 to match the live project's major version; [run 47332236453](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47332236453) is currently pending. That run also adds explicit update/delete coverage for all four record types; do not treat those new assertions as verified until the run completes. It covers simulated authenticated-owner derivation, ignored forged owner fields, idempotent replay and key-reuse rejection, CAS conflict, revision advancement, tombstone/anti-resurrection, cross-owner partitioning, anonymous RPC denial, private-schema/table privilege isolation, function-owner public-schema restriction, strict integer revision validation, 2 MiB server payload limit, SHA-256 request fingerprints with the digest helper restricted to the non-login function owner, strict operation-envelope and four record-specific payload allowlists, invalid field/type/date rejection, concurrent duplicate requests, and competing same-revision writes.

This is evidence for a disposable PostgreSQL prototype using copies of the four audited SEM table shapes, fixed table-specific writes, owner-scoped RLS, a non-login/non-superuser function owner without RLS bypass, private metadata isolation with forced owner-scoped RLS on private state/receipt tables, and a simulated legacy revision backfill, and the existing live `pgcrypto` extension in the `extensions` schema with helper execution restricted to the non-login function owner. It does not validate Supabase JWT verification, real PostgREST exposure/dispatch, production RLS/grants/default privileges, migration/backfill against production rows, or application integration. The prototype is not production-ready and must not be deployed. The outbox remains disconnected; current direct Supabase writes remain the only app write path.

## Live Supabase security setting noted (read-only, 2026-12-04)

The project's Supabase security issue check reports one warning: **Leaked Password Protection Disabled**. This is an Auth configuration setting, separate from the SEM sync prototype. It was not changed because enabling it can affect password acceptance and account recovery/sign-in behavior. Review with the project owner and enable through Supabase Auth settings after planning user impact. Supabase guidance: [Password security and leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Code-level observations

- Cryptographically secure lease token generation is preferable to `Math.random()`; it is not authentication and does not make local data confidential.
- The adapter's `accountId` is a local partition key only.
- IndexedDB transaction completion is the persistence boundary exposed by the browser; default durability and device storage policy still vary.
- Browser wall-clock timestamps are not a trusted distributed clock. Server compare-and-swap and idempotency must decide correctness.
- The allowlist of record types is useful defense-in-depth, but server-side table/field allowlists remain mandatory.
- The Playwright workflow now runs Chromium, Firefox and WebKit. Run #57 passed all 12 browser scenarios (four scenarios per engine). Quota/eviction, private-mode and broader storage-failure behavior remain unverified.
- A 2 MiB serialized upsert payload ceiling is enforced in the pure core. Server-side limits are still required; this ceiling is not a substitute for schema validation.
- IndexedDB `blocked` is a non-terminal upgrade notification. The adapter waits for the request to complete and exposes an optional notification callback; the corrected blocked-upgrade regression passed in Chromium, Firefox and WebKit in run #57.
- Snapshot freezing and canonical fingerprinting now include cycle detection to prevent corrupted cyclic records from causing unbounded recursion. The dedicated cyclic-payload regression test passed in run #60 (15/15 unit tests; 12/12 browser tests across three engines).

## Latest failure-injection and account-partition evidence (2026-12-04)

- Run #81 failed 19/20: the injected synchronous write failure was not returned as the original `QuotaExceededError`.
- Run #84 repeated that failure after a first incomplete error-priority change.
- Run #90 passed 20 unit tests and failed 1/21. The quota-style synchronous write-failure test passed after the adapter began catching the thrown error and aborting the transaction. The remaining failure was an over-strong account test: it expected the storage adapter itself to prevent a caller from querying another account's partition. The adapter intentionally accepts an `accountId` parameter and is **not an authentication boundary**.
- That incorrect assertion was removed in commit `3dd2d8e6e36f2f9da93a6c8b466605a581fc4817`. The corrected test now checks that Account B's normal scoped list/claim sees only B's rows, while Account A's pending operation remains intact and is available again when A's partition is reopened. This is a storage partition/recovery test, not a test of a real login flow or authorization.
- An additional asynchronous request-error injection test was added in commit `f030c5936232889aae825851f3cbce5224525835` to check that the original quota DOMException survives the request error and transaction abort path. This is simulated failure injection, not a physical browser quota exhaustion test.
- Run #94 completed successfully with 22/22 unit tests and 12/12 real-browser tests across Chromium, Firefox and WebKit. It covered the corrected account-partition assertion and simulated synchronous/asynchronous quota-style write failures.
- No live Supabase schema, grants, policies, data, or production sync code were changed.

## Release gates (must all pass before live integration)

1. Disposable PostgreSQL/Supabase integration tests prove atomic compare-and-swap, unique idempotency receipts, replay behavior, tombstones, ownership enforcement and concurrent duplicate handling.
2. RLS, table grants and default function privileges are independently reviewed; test authenticated cross-account and anonymous access. Explicitly revoke unnecessary table privileges and unintended function EXECUTE grants. Never rely on RLS alone to protect TRUNCATE or privileged paths.
3. Browser suite passes on Chromium, Firefox and WebKit, including upgrade/blocked DB, reload, close/reopen and stale worker (passed in run #57); clock-skew behavior is covered by a fake-clock test (run #63 passed 16/16 unit tests); malformed-record handling beyond cyclic payloads, quota exhaustion and eviction remain required before release. Transaction aborts are covered by run #79; broader physical storage-failure behavior remains unverified. IndexedDB open failure/retry is covered by run #66 (17/17 unit tests).
4. Logout/account-switch behavior and unsynced-data recovery are specified and tested.
5. A documented rollback plan and observability for stuck, retried, blocked and permanently rejected operations exist.
6. Human review explicitly approves the integration plan. No automatic merge or deployment.

## Current decision

**Keep isolated. Do not merge or connect this prototype to the live sync loop yet.** Continue with failure-injection and cross-browser tests, then server contract tests in a disposable environment. The existing live project's table-grant review is also a release gate; do not apply permission changes without a separately reviewed migration and rollback.

## Application session-fence integration evidence (2026-12-04)

- Wired the session-fence primitive into the development-branch SEM Studio app. `syncCurrentData()`, `loadCloud()`, and cloud plan deletion are session-tracked; account identity and storage key are captured before remote work.
- Sign-out fences the active generation and drains tracked requests before calling Supabase sign-out. Switching from Account A to B drains A before activating B.
- Delayed cloud reads are checked before merge; stale load errors are bound to their originating token and cannot overwrite the new account's UI status.
- Cloud plan deletion now includes an explicit `user_id` filter and is tracked by the fence. Local plan deletion is persisted to the active account key before the remote request.
- The expanded Playwright suite passed **39/39 tests** across Chromium, Firefox and WebKit in [run 47313811930](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47313811930). It includes nine app lifecycle scenarios per browser: sign-out during delayed reads, sign-out during upsert, sign-out during plan delete, A-to-B transition after delayed A reads, suppression of stale A error UI, A-to-B switching while an A upsert is pending, local edits saved during sign-out drain, failed Account A upsert preserving the local unsynced workspace, and double sign-out issuing only one Supabase sign-out.
- The same run passed **23/23 IndexedDB outbox unit tests**. Session-fence unit tests passed **5/5** in [run 47313812017](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47313812017), and outbox-core tests passed **14/14** in [run 47313812277](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47313812277).
- These tests use a mocked Supabase client and deferred requests; no live Supabase calls were made. The fence does not cancel already-dispatched HTTP requests; it drains tracked work before changing the auth session.
- The A-to-B-to-A workspace round trip passed across Chromium, Firefox and WebKit in [run 47317867761](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47317867761). An initial external-auth implementation produced six cross-browser failures in run 47318941618 because the old account's cloud load blocked a new session transition; the implementation was changed to serialize only the session transition, not the subsequent cloud load. A subsequent run passed **23/23 IndexedDB unit tests and 63/63 Playwright browser tests** across Chromium, Firefox and WebKit in [run 47323557375](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47323557375). This suite includes external SIGNED_IN/SIGNED_OUT reconciliation, sign-in waiting behind pending sign-out, reload recovery, offline reconnect, and coalesced saves. The session-fence and outbox-core workflows also completed successfully on the same commit in runs [47323557362](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47323557362) and [47323557871](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47323557871). Broader retry/tombstone behavior and disposable-database server contracts remain open release gates.
- The IndexedDB outbox is still **not connected** to the app. These tests do not prove server-side authorization or replace the disposable-database server contract tests. No live Supabase schema, grants, policies, functions, data or production configuration were changed.



## Disposable PostgreSQL 17 contract verification (2026-12-04)

- [Run 47332699797](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47332699797) passed on PostgreSQL 17.12 in an ephemeral container. The sequential contract assertions and independent-session concurrency assertions both completed successfully.
- The new PG17 run covers update and delete branches for all four SEM record types, owner derivation, RLS and forced private-metadata RLS, idempotency/replay, key-reuse rejection, CAS conflicts, revision advancement, tombstones/anti-resurrection, anonymous denial, payload validation, concurrent duplicate replay, and competing same-revision writes.
- This closes the PostgreSQL-major-version-aligned disposable prototype test gate only. It does not close real Supabase JWT/PostgREST integration, production grants/default privileges, production schema migration/backfill, or the single-writer cutover gates.
- Application workflows on PR HEAD also passed: IndexedDB browser/unit workflow [47332699822](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47332699822), outbox core [47332699834](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47332699834), and session fence [47332699854](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47332699854). The IndexedDB job completed unit and Chromium/Firefox/WebKit browser test steps.
- No live Supabase schema, policies, grants, data, auth settings, or production sync paths were changed. Keep the adapter isolated; no merge/deploy without explicit review and authorization.

## Latest exact-HEAD CI rerun (2026-12-04)

On commit `e0ce9019eb417291cc6b572f2353ed3cc7597634`, all four relevant workflows completed successfully: disposable PostgreSQL 17 server contract [47336355794](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355794), outbox core [47336355829](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355829), session fence [47336355806](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355806), and IndexedDB unit plus Chromium/Firefox/WebKit browser tests [47336355857](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355857). These are isolated CI checks only; they do not validate production Supabase JWT/PostgREST behavior or authorize integration, migration, merge, or deployment.


## Latest exact-HEAD verification: expanded legacy-ID regression (2026-12-04)

On development HEAD `bfa9031459f1fd50bdd80e7c1fff49bc0348dc13`, all four isolated workflows passed:
- IndexedDB unit and Chromium/Firefox/WebKit browser tests: [47375869912](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375869912)
- Outbox core: [47375870094](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375870094)
- Session fence: [47375869852](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375869852)
- Disposable PostgreSQL 17 contract and concurrency tests: [47375870011](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47375870011)

The expanded browser regression inserts legacy IDs into each currently synced collection (episodes/scripts, content plans, media assets), awaits the save operation and sync completion, and compares live-memory UUIDs with the account-scoped localStorage UUIDs. This closes that specific mocked-browser regression test only. It does not close real Supabase JWT/PostgREST integration, production-equivalent privilege review, migration/backfill rehearsal, or single-writer cutover. The outbox remains disconnected and the PR remains Draft/unmerged.


## Application write-path review (2026-12-04)

Static review of the app sync path is recorded in [SEM_SYNC_APPLICATION_WRITE_INVENTORY.md](SEM_SYNC_APPLICATION_WRITE_INVENTORY.md). It confirms the current direct writers are full-collection upserts for scripts, plans and media assets, plus a separate direct plan delete. The app does not currently write `sem_approval_items` in this path.

A deletion reliability gap is now an explicit release blocker: `removePlan()` removes the local plan before sending the cloud delete, but a failed delete is not persisted as a retryable operation. Since cloud loading merges remote rows first, an undeleted remote plan can reappear later. The outbox must support durable delete operations/tombstones and idempotent retry before integration; no collection-snapshot absence inference is acceptable.

Latest code/test commit `a4fd4218303e94bd86c53dd1d7adfe1e3cbebd28` passed all four CI workflows:
- IndexedDB unit and Chromium/Firefox/WebKit browser tests: [47396249488](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47396249488)
- Outbox core: [47396249311](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47396249311)
- Session fence: [47396249222](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47396249222)
- Disposable PostgreSQL 17 contract/concurrency: [47396249169](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47396249169)

The four passing workflows validate isolated tests only. They do not establish real Supabase JWT/PostgREST integration, production migration/backfill, effective grants/default privileges, or safe cutover. PR #30 remains Draft and unmerged; the outbox remains disconnected.


## Delete acknowledgement hardening (2026-12-04)

The pure outbox core now requires the server acknowledgement's `deleted` boolean to match the queued operation type before removing the operation. This prevents a delete from being cleared by an upsert-shaped acknowledgement (and vice versa). Added focused tests for empty delete payloads, delete claim behavior, mismatched acknowledgement outcome, and valid delete acknowledgement. This remains a local queue contract; it does not itself create a server tombstone or guarantee a durable delete until a real server contract is integrated.


## Explicit stale-upsert anti-resurrection test (2026-12-04)

The disposable PostgreSQL contract now includes a regression test that deletes a content-plan row, confirms the server advances its revision and retains a tombstone, then submits an upsert at the tombstone's current revision using a different operation ID. The upsert must fail with the tombstoned-record error. This complements revision-CAS checks: even a caller that guesses or learns the latest revision cannot recreate a deleted record through ordinary upsert. The test remains disposable-only; it is not a live Supabase migration or evidence of production integration.


## Idempotent delete replay after lost acknowledgement (2026-12-04)

Added a disposable PostgreSQL regression assertion that repeats the exact same delete operation ID and immutable request after the first delete has committed. The server must return the original receipt as `outcome=replayed`, with the original tombstone revision and `deleted=true`, rather than executing another mutation or returning an ambiguous result. This models a client that successfully sent a delete but lost the network response before acknowledging/removing its local outbox item. The test is not evidence of a live Supabase deployment.


## Full-snapshot payload integration gate (2026-12-04)

Review of the disposable PostgreSQL upsert mapping identified an important data-loss hazard if a future client sends partial objects: the candidate currently replaces all mapped columns, so omitted nullable values become NULL and omitted non-null fields fall back to defaults. It is not a patch API. A follow-up static review of the current app mapper at HEAD `e0487618` confirms ordinary script, plan and media collection snapshots currently emit complete mapped row fields with explicit nullable/default normalization. However, backup import accepts object-shaped records without validating every required per-table field, so older or malformed imports can still be defaulted or incomplete. Validate and normalize imported rows and add field-preservation tests before integration. This remains an open release gate; no app sync path was changed.

## Same-record local/cloud conflict risk (2026-12-04)

The app's remote-first `loadCloud()` merge keeps the remote row whenever a matching ID exists and only adds local rows whose IDs are absent remotely. A local edit to an existing record that failed to upload can therefore be overwritten by the older cloud version on reload/re-authentication. Existing reload tests use a new local ID and empty mock cloud; they do not test this same-ID case. Before integration, introduce durable per-record dirty/operation state and a server revision baseline, then merge by operation/revision and surface genuine concurrent-edit conflicts. Do not blindly prefer either side. Add browser tests for same-ID failed edits, reload, reconnect, concurrent remote edits and account switching.


## IndexedDB delete persistence and account partition regression (2026-12-04)

Added a focused adapter regression that enqueues a content-plan delete with a nonzero expected revision, closes the IndexedDB connection, reopens it, and verifies the operation remains a delete with its original account, record ID, expected revision and null payload. The test then claims the delete after restart and verifies a second account's delete with the same operation ID remains in that account's partition and can only be claimed under that account. This verifies local persistence and account partitioning in the fake-IndexedDB adapter; it does not establish actual server deletion, tombstone retention, or production authorization. Latest test commit: `602a3c8c555a30c0e1a7e1b9e6f10bf910842d6c`; exact-HEAD CI must pass before treating the test as verified.


## Conflict-resolution design recorded (2026-12-04)

The companion design proposal is now committed as [SEM_SYNC_CONFLICT_RESOLUTION_DESIGN.md](SEM_SYNC_CONFLICT_RESOLUTION_DESIGN.md). It specifies durable per-record base/local/remote state, immutable revision-bound operations, three-way conflict detection, explicit user resolution for same-field and delete-vs-edit conflicts, tombstone lifecycle, backup normalization, and browser/disposable-server acceptance tests. This is a design specification only: none of these conflict-resolution behaviors should be assumed implemented in the application. In particular, the current remote-first merge still has the same-ID overwrite risk described above. The outbox remains disconnected, PR #30 remains Draft/unmerged, and production changes remain prohibited without explicit approval.
