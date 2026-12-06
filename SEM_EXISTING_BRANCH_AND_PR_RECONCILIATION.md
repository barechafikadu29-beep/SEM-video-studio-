# SEM Existing Branch and Pull Request Reconciliation

**Review date:** 2026-12-06  
**Purpose:** identify existing parallel implementation work, avoid duplicate changes, and establish a safe integration order.  
**Scope:** GitHub default branch, open pull requests and selected branch contents. This is a source-control review, not a deployment or live database audit.

## Current repository reality

The default branch `main` remains a small baseline:
- `README.md`
- `SEM-Studio-Online.zip`
- `SEM-Video-Studio-Starter.zip`
- `SEM_SYNC_OUTBOX_RISK_REGISTER.md`
- `teacher-assistant-mvp/index.html` (local-only lesson planner)

The broader teacher-template, DOCX parsing, cloud sync and security work is distributed across open draft pull requests and their feature branches. These are not part of `main` and must not be described as released or deployed.

## Relevant open pull requests

| PR | Workstream | Verified scope / contribution | Integration note |
|---|---|---|---|
| #2 | MVP foundation documentation | Product README, requirements, architecture, privacy/QA docs and repository hygiene; it does not contain the template builder or DOCX parser | Useful documentation baseline; still draft and not merged. |
| #4 | Local planner XSS | Replaces dynamic inline handlers in the local lesson planner with escaped data attributes and delegated clicks | Direct overlap with `sem-teacher-planner-hardening`. Do not open a duplicate PR. Compare and consolidate the stronger import validation with this existing fix. |
| #15 | Dynamic-handler security | Cloud-prototype and local-planner delegated handlers, browser regression tests and a focused CI workflow | Existing browser-test work should be preferred over duplicating the same XSS tests. It targets feature branches, not a production release. |
| #16–17 | Teacher templates | PR #16 adds the local TXT/Markdown/CSV template builder, browser/parser tests and architecture notes on top of `sem-development`; #17 adds release/QA gates | This is the actual template-builder implementation chain; still draft. |
| #18 | Repository overview | Restores a project-level README | Reconcile with the more complete product README in #2; avoid competing root README versions. |
| #20 | Sync merge characterization | Synthetic tests for existing merge behavior | Required evidence before selecting a sync policy. |
| #21 | Supabase baseline | Read-only baseline recovery and migration evidence | Treat as historical/read-only evidence; independently re-check the live project before relying on it. |
| #22 | Legacy workspace consent | Account-scoped browser storage and explicit consent/archive behavior, with synthetic account-switch tests | Directly addresses the localStorage cross-account adoption risk found in the ZIP. Open draft; not released. |
| #24–26 | Conflict/outbox foundations | Conflict decision core, outbox core, server-authoritative sync contract and rollout gates | Keep as isolated prototypes until disposable database tests and RLS verification pass. |
| #27 | Schema mapping | Recovered migration and documented table/RLS mapping, plus recommended revision/tombstone/receipt design | Mapping says existing policies are user-scoped; no live verification was performed in this review. It is not an additive migration or production change. |
| #28 | Outbox immutability | Deeply immutable operation snapshots | Dependency for reliable outbox behavior; still draft. |
| #29 | Sync coalescing | Queues a second sync pass when edits occur during an active request; synthetic tests cover latest snapshot, failure and account switch | Addresses the dropped-overlapping-save risk. It does not provide conflict-safe offline sync or deletion tombstones. |
| #30 | Durable IndexedDB outbox | Account-scoped durable outbox prototype and tests; current head `9082cf8b2f6c16fec5a4c3309edba4e9927c9d22` | All 7 associated workflows passed on the current head, but PR remains open/draft. Keep unmerged; do not connect to production without separate approval and all release gates. |

Other open work includes identity/access-control architecture (#13), sync recovery plan (#14), notification centre (#12) and tutor marketplace (#10). These remain planning or isolated work and should not outrank core teacher workflow, privacy, template import, account isolation and recovery.

## Branch relationships and integration order

### Main development line

- `sem-development` is a broad working branch containing the teacher template builder, DOCX parser pilot, architecture/specification documents, tests and the working cloud prototype path.
- The live compare against `main` reports `sem-development` as **368 commits ahead and 7 behind** (diverged). Do not merge it wholesale or treat its head as a release. Reconcile the divergence and review selected features/tests in small, traceable PRs.

A direct file comparison identified the net source differences visible in the seven main-only commits:
- `main` contains `SEM_SYNC_OUTBOX_RISK_REGISTER.md`, which is absent from `sem-development` and must be preserved if integrating the development line.
- `sem-development` contains the safe delegated `data-action` / `data-id` planner renderer; `main` currently contains the older inline `onclick` renderer. The main-side history includes a restoration commit that reintroduced that older planner version. Preserve the safe renderer when reconciling.
- The comparison also includes XML guard commits and subsequent reverts; review the actual final tree rather than assuming every commit message represents a retained change.

- PR #16 is based on `sem-development`; PR #17 and PR #21 build on PR #16's clean template branch. PR #27 builds on PR #21. Therefore the `sem-sync-schema-mapping-review` branch tree is a cumulative snapshot of this broader line, not a standalone implementation introduced by PR #27.
- `mvp-foundation-2026-12-03` / PR #2 is a separate, earlier documentation-and-hygiene branch from `main`; it is not the source of the template builder or DOCX parser.

The cloud-prototype branches form a dependency chain:
1. #20 characterizes current merge behavior.
2. #22 adds explicit legacy import consent and account-scoped local browser storage.
3. #29 adds sync coalescing on top of #22.
4. #24/#25/#26/#28 build conflict/outbox/server-contract components in dependent branches.
5. #30 adds the durable IndexedDB outbox on the deeper outbox branch.

The template/document branches are another workstream:
1. #2 introduces the MVP foundation and document/template work.
2. #16/#17 add template portability and release/QA work.
3. #11 supports test extraction for the template JSON parser.
4. #15 includes browser tests for dynamic-handler safety.

Review dependencies in order. Do not cherry-pick a downstream branch into `main` without its prerequisite commits and tests.

## Findings from the ZIP review and their existing fixes

- The root `SEM-Studio-Online.zip` contains an older cloud prototype with a global localStorage key and a destructive backup import. PR #22 contains a consent-based account-storage migration safeguard; PR #29 includes that branch and improves sync coalescing. The current root ZIP itself is unchanged and does not contain those fixes.
- The ZIP's plan and approval list actions used dynamic inline handlers. PR #15 changes the working `test-online/SEM-Studio-Online/index.html` branch source and adds static/browser tests. The root ZIP remains unchanged.
- The local lesson planner on `main` has the same imported-ID inline-handler risk. PR #4 addresses it; PR #15 also adds a browser regression test for the local planner.
- The separate `sem-teacher-planner-hardening` branch adds stricter versioned backup validation and atomic local persistence on top of a similar renderer fix. It is not a replacement for PR #4/#15 and should not become a duplicate PR. Reconcile its import-validation ideas into the existing planner security work after review.

## Focused verification performed during this review

The actual helper/function bodies on the open draft branches were exercised with synthetic in-memory state:

- PR #22 account-storage helper: 6 scenarios passed — decline and archive, explicit consent, invalid legacy JSON preservation, second-account isolation, returning-account restoration and one-time legacy detection.
- PR #29 sync function: 3 scenarios passed — a save during an active request causes a latest-snapshot second pass, a failed write is not reported as success, and an account switch retries under the new account.
- These are focused synthetic checks, not the repository's full CI suite, live Supabase tests or proof of production readiness. Separately, GitHub Actions currently reports success for PR #15's dynamic-handler security workflow; all three PR #16 template/DOCX workflows; PR #22's legacy-consent workflow; both PR #29 workflows; and all seven PR #30 workflows on its current head. PR #4 and PR #27 have no workflow runs associated with their current heads.

## Supabase evidence boundary

PR #27's schema mapping branch includes a recovered historical migration with four user-owned tables and RLS policies, and its document records a read-only baseline from 2026-12-04. That is stronger evidence than the ZIP alone, but this review did not connect to or query the live Supabase project. Confirm current live schema, grants, policies, Auth settings and storage configuration in a separate read-only audit before declaring account isolation verified.

The current schema mapping also documents important limits: no revision columns, no consistent updated_at fields, no deletion tombstones, and per-user policies rather than future school/workspace membership. Therefore the existence of RLS policies does not make the present direct-upsert sync protocol conflict-safe or ready for multi-school use.

## Template builder static inspection

The cumulative `sem-sync-schema-mapping-review` branch contains `teacher-assistant-mvp/template-builder.html` (45.8 KB) and a Playwright browser suite with 21 named scenarios. The UI truthfully limits current browser import to TXT, Markdown and CSV (1 MB cap); DOCX is a separate parser pilot and not enabled in the upload UI. The prototype is local-only and explicitly warns against confidential or student-identifying files. Static checks in this review passed: embedded JavaScript syntax, no inline event-handler attributes, no `innerHTML` assignment in the script, text-only rendering helpers, a 1 MB size limit and no network fetch in the builder script. The 21 Playwright tests were inspected but not executed in this review.

## Latest GitHub Actions snapshot

As of 2026-12-06, the current PR heads were re-fetched. PRs #4, #15, #16, #17, #22, #27, #29 and #30 are all open, draft and unmerged. The associated completed checks are:
- #15: dynamic-handler security workflow — success.
- #16: DOCX parser runtime, template builder and template-builder browser workflows — all success.
- #22: legacy-workspace import-consent workflow — success.
- #29: legacy-consent and sync-coalescing workflows — both success.
- #30: migration preview, session fence, conflict resolution, outbox core, browser safety, disposable PostgreSQL contract and durable IndexedDB outbox workflows — all seven success on head `9082cf8b2f6c16fec5a4c3309edba4e9927c9d22`.
- #4 and #27: no workflow runs associated with their current heads.

A green workflow is evidence for its specific tests only; it is not approval to merge, deploy or treat a prototype as production-ready.

## Recommended canonicalization decision

Do not choose the ZIP, the local planner, or one cloud branch as the production source of truth yet.

Treat `sem-development` as the richest existing working line for teacher templates and DOCX parser research, not as a release candidate. It is 368 commits ahead and 7 behind `main`, so its history and divergence need reconciliation before any integration. PR #16 adds the actual template builder on that line; PR #21/#27 add the recovered schema baseline and mapping. PR #2 is a separate documentation baseline from `main`, not the template-builder source. Review the working code, parser security, test evidence and integration boundaries in small slices before adoption.

Keep `main` as the stable baseline while:
1. reviewing #2's template/document workflow and tests;
2. consolidating #4 and #15 security fixes without duplication;
3. validating #22/#29 account-scoped migration and sync coalescing;
4. reconciling #21/#27 Supabase evidence with the live project in read-only mode;
5. keeping #24–30 sync components isolated until database-level tests pass.

No PR was merged, closed, retargeted or modified during this review. No production deployment, live database write or publishing action was performed.


## Teacher-template and DOCX integration decision — 2026-12-06

### PR #16 and #17 boundaries

PR #16 is a focused eight-file teacher-template feature based on `sem-development`. Its changed files are limited to the template-builder browser UI, template-specific tests, teacher-assistant README, import architecture and two CI workflows. The current head has three successful checks: DOCX parser runtime, template builder and template-builder browser. PR #17 adds only the template-builder release checklist on top of PR #16. Keep this as a separately reviewable feature slice; do not bundle it with cloud sync or production identity work.

The template builder is local-only. TXT, Markdown and CSV import and SEM template JSON backup are available; the teacher reviews and confirms detected structure. Browser source-file size is capped at 1 MiB and JSON template backup at 256 KiB. Saved templates/plans use this browser's local storage. There is no cloud template store, school sharing, organization permissions, multi-device sync or exact-layout export.

### DOCX parser pilot — remain disabled

The DOCX parser is not enabled in the browser upload UI and is not connected to cloud storage. The runtime uses a worker thread with bounded input, timeout and V8 heap, plus ZIP preflight limits and a restricted-container pilot. A worker thread is not an OS security sandbox. The Docker pilot must be invoked with non-root, read-only, no-network and resource limits; CI execution does not establish a hosted upload service.

The DOCX XML security review explicitly says the parser is development-only and not approved for untrusted production uploads. Keep it disabled until differential/adversarial XML tests, a representative non-sensitive Word/LibreOffice fixture corpus, independent security review, hosted OS-level isolation, and privacy/security approval are complete. Do not describe DOCX as a supported upload format.

### Integration order

1. Reconcile the safe planner renderer and strict import validation within existing PR #4/#15 work; do not create a duplicate planner-hardening PR.
2. Review PR #16 as a discrete local-only teacher-template feature; use PR #17 as its release/QA gate.
3. Keep PR #21/#27 schema evidence separate and verify the live Supabase project read-only before claiming live RLS or workspace isolation.
4. Keep PR #22/#29 account-scoped storage and sync-coalescing safeguards in their dependent chain; they do not establish conflict-safe, durable offline sync.
5. Keep DOCX parser research isolated and the upload feature disabled until its release gates pass.

No PR was merged, retargeted or modified during this audit. No deployment, publishing, production database write or paid infrastructure action was performed.


## Planner and cloud click-handler review — 2026-12-06

### PR #4 local planner

The current PR #4 branch removes dynamic inline JavaScript from saved-plan Open/Delete controls. It escapes displayed text and IDs, uses `data-action`/`data-id` attributes and delegated click handling. Remaining inline `onclick` attributes found in the inspected file are static page controls (New plan, Clear form, Import backup), not interpolated imported IDs. This is a meaningful XSS fix.

The import path is still permissive: it parses the entire selected JSON file without a byte cap, accepts any non-array object as a plan record, does not enforce a versioned schema or field/type/length bounds, and merges arbitrary properties into local records. Therefore PR #4's renderer fix should not be described as complete backup-import hardening. Reconcile the stricter versioned validation and bounded/atomic local restore ideas from the existing `sem-teacher-planner-hardening` branch into this existing PR #4/#15 work; do not open a duplicate PR. PR #4's current head has no workflow run associated with it in the latest status snapshot.

### PR #15 cloud prototype

The PR #15 branch removes dynamic inline handlers from the cloud prototype's plan removal and approval-queue status controls. Its renderer escapes IDs into data attributes and a delegated listener accepts only the known remove action and the two allowed status values. A scan of the inspected branch file found no remaining inline `onclick` attributes. Its tests cover malicious imported IDs in local planner Open/Delete and cloud prototype Remove/Approve controls; the PR's dynamic-handler security workflow currently succeeds.

The cloud prototype still uses `innerHTML` for several rendered lists. In the inspected paths, displayed data and data attributes are escaped and no dynamic inline handlers remain; this is not equivalent to proving every HTML sink safe under future changes. Keep the static/browser regression tests and expand them when new renderers/actions are added.

The cloud prototype's “Approved” value remains a client-side status label, not an authenticated approval event. It does not prove reviewer identity, role authorization, immutable audit history or server-side enforcement. Do not present it as a production approval workflow.

### Adoption recommendation

Adopt PR #4/#15 as focused dynamic-handler security work only after the remaining import-validation gap is addressed and their branch dependencies are reconciled. Preserve the existing tests and add tests for malformed/oversized backups, duplicate/missing IDs, unsupported fields, atomic failure behavior and malicious metadata. Keep all data synthetic during tests. No PR was changed or merged during this review.


### Existing planner-hardening branch: import-validation candidate

A direct source comparison of `sem-teacher-planner-hardening` with PR #4 confirms the hardening branch adds a focused backup-validation block that can be reviewed for porting into the existing PR #4 work. It supports a version-1 `{schemaVersion, exportedAt, plans}` backup envelope and backward-compatible legacy arrays; caps files at 2 MiB, collections at 1,000 plans and individual fields at 12,000 characters; allows only the known planner fields; validates string IDs against a restricted pattern; rejects duplicate IDs, unknown properties, invalid durations and unsupported statuses; and normalizes imported records to an allowlist. It checks merged collection size before writing the merged localStorage value, so a validation/merge failure leaves the existing collection unchanged.

The branch has six focused Node tests covering legacy/versioned formats, normalization, hostile IDs, unknown fields, duplicate IDs, oversized fields, duration/status validation and collection limits. These tests were inspected but not run in this audit. The import flow confirms the merge count but does not provide a detailed per-ID collision preview; decide whether that UX is required before adoption. The `Reviewed` status remains a local label, not authenticated review.

**Port recommendation:** use the hardening branch's bounded parser/normalizer and regression tests as a candidate patch to PR #4's already-safe delegated renderer. Preserve the PR #4 branch's existing UI/security fix and add browser tests for malformed/oversized backups, quota/write failure and merge behavior. Do not merge the standalone hardening branch wholesale or open a duplicate PR.


## Follow-up verification — 2026-12-06

### Planner backup-validation branch versus existing PRs

The current `sem-planner-backup-validation-integration` branch head is `309db7a918cf05faf84fb49886024e7657e975d3`. Its ancestry starts at PR #4's exact head `9e301c29cadba3fd746a3491d06ab1910ba73fda`. PR #4 is still open/draft, targets `main`, and changes only the local planner HTML. The backup-validation branch is therefore a direct focused extension of PR #4 and should be reconciled there rather than opened as a second standalone planner security PR.

PR #15 remains a separate open/draft change based on `sem-fix-template-json-ci-tests`. It changes the cloud-connected prototype and adds a Chromium regression for the local planner. Its local planner test covers malicious imported IDs on Open/Delete; its cloud prototype changes and tests cover plan removal and allowlisted approval-status actions. Preserve this complementary browser coverage, but do not confuse the cloud app file with the PR #4 local planner file.

**CI evidence correction:** run [47633779543](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47633779543) succeeded on the preceding branch commit `df4a44a`, and its actual log reports seven import-interaction tests passed. The current branch head `309db7a` was pushed afterward to retrigger the workflow; the successful run does not identify that newer SHA as its tested head. The inspected test file contains seven Node VM interaction cases. Do not claim 19 tests or a separate 12-case parser suite based on this evidence. The strict parser's schema/field/record rules are implemented in the actual import handler, but need a dedicated parser test suite to provide direct, granular regression coverage.

Recommended next code action: add dedicated table-driven parser tests for legacy and versioned envelopes, unsupported schema/root, unexpected envelope keys, invalid timestamps, malformed/duplicate IDs, unknown fields, type/length/duration/status bounds, record count and normalization. Keep the existing seven import-interaction tests. Then rerun the workflow on the exact final branch head and review the patch against PR #4 before deciding whether to update that PR branch. No merge or deployment.

### PR #33 migration-lease adapter — isolated, CI not verified

PR #33 is still open/draft and based on `sem-migration-recovery-state-machine`. Its changed files add a standalone IndexedDB adapter, documentation, unit/browser tests and a workflow. The adapter restricts database names to the `sem-migration-lease-prototype-` prefix and stores leases/stages in its own prototype database. The design note explicitly says it is not authentication or authorization and is not approved for integration.

The latest migration-lease workflow attempts were cancelled, and the related durable-outbox workflow was also cancelled before test execution. Cancellation is not a pass or a failure result; no current green evidence was established in this inspection. Keep PR #33 draft and isolated. Do not connect it to PR #30's outbox, PR #32's migration runner, existing workspace data, sign-in, Supabase, production sync or deployment. Browser wall-clock expiry remains a coordination hint, not an authorization boundary.
