# Smart Education Media (SEM) — Master Roadmap

**Updated:** 2026-12-06  
**Roadmap status:** Working master plan; implementation status is evidence-based  
**Current documentation branch:** `sem-teacher-workspace-architecture`

## Product north star

SEM is a multilingual education-support and media platform for teachers, schools, learners and families. Its first responsibility is to help teachers plan, teach, assess, reflect, communicate and develop professionally. Its media capabilities transform authorized learning materials into accessible, engaging formats while preserving source provenance and requiring human review before distribution.

SEM supports English, Afaan Oromoo, Amharic and Tigrigna. It should respect local curriculum, culture, language, available resources and each teacher's professional judgment. AI assists; educators remain accountable decision-makers.

## Operating principles

- Teacher-first, human-controlled workflows.
- Evidence-aware educational guidance and clear source provenance.
- Privacy, child protection and tenant isolation by design.
- Multilingual quality validated by educators and fluent speakers.
- Free/open-source options preferred where quality, privacy and sustainability permit.
- Modular architecture, versioned contracts, tests and reversible changes.
- Human approval for consequential decisions and external publishing.
- Distinguish prototype, tested, integrated, production-ready and deployed states.

## Master workstreams

| ID | Workstream | Priority | Verified position | Next milestone |
|---|---|---|---|---|
| WS-01 | Core platform and architecture | Critical | Teacher workspace architecture proposal committed on isolated branch | Audit app packages, identity, data model and module boundaries |
| WS-02 | Teacher workspace and teaching assistant | Critical | Local lesson planner exists; current-state audit documents local-only behavior and import/rendering risks | Harden backup import/render boundary, then build dashboard and class context |
| WS-03 | AI media and video production | High | Product requirements and workflow concepts exist in prior planning; current integration not verified by this audit | Define provider-neutral media job contract, source rights and review pipeline |
| WS-04 | Multilingual platform | High | Planner exposes four language choices; no localized interface or validated generation found in inspected planner | Define locale model, terminology glossary and human evaluation sets |
| WS-05 | School administration and assessment | High | Broad requirements known; implementation not verified in inspected planner | Inventory actual school/assessment modules and role boundaries |
| WS-06 | Security, privacy and child protection | Critical | Sync/migration safety prototype and risk documentation exist; planner has local import hardening need | Threat model and authorization inventory across app packages |
| WS-07 | Testing, documentation and release readiness | Critical | PR #30 CI has previously passed seven workflows at a recorded head; current PR head must be rechecked before relying on that result | Establish test matrix and release gates per module |
| WS-08 | Curriculum intelligence | Medium | Requirement only | Model curriculum jurisdiction, academic year, competency mappings and source licensing |
| WS-09 | Learning analytics | Medium | Requirement only | Begin with teacher-reviewed aggregate patterns; assess validity and bias |
| WS-10 | Research and evidence library | Medium | Requirement only | Define approved source registry, update cadence and citation/provenance rules |
| WS-11 | Accessibility and inclusion | High | Differentiation field exists in local planner; no conformance audit completed | Accessibility baseline and differentiated-content quality tests |
| WS-12 | Content sharing and marketplace | Later | Requirement only | Define rights, licensing, moderation, creator ownership and takedown model |
| WS-13 | Sustainable business model | Later | Requirement only | Compare school licensing, institutional plans and low-cost individual tiers without blocking free core access |

## Immediate sequence

### Track A — teacher planner safety and workflow
1. Harden imported backup schema and dynamic list rendering.
2. Add regression tests for hostile IDs, malformed data, duplicate IDs and size limits.
3. Add explicit schema version and resilient backup round-trip.
4. Design teacher dashboard and class/subject context using synthetic data only.
5. Add provider-neutral assistant draft interface; no real learner PII in prompts.
6. Add review and export workflow with human approval.

### Track B — repository and architecture discovery
1. Inspect both tracked ZIP archives in an isolated workspace.
2. Inventory application entry points and duplicate/competing implementations.
3. Map actual authentication, database tables, RLS/policies, storage and API writes.
4. Compare implementation to the architecture and classify implemented/partial/planned/absent.
5. Maintain a traceable feature-to-file-to-test map.

### Track C — safe AI media pipeline
1. Define source ingestion and rights metadata.
2. Define structured generation jobs and provider abstraction.
3. Keep source materials private and outputs in draft state.
4. Add language/factual/accessibility review.
5. Require explicit approval before external publishing.

### Track D — security and release readiness
1. Threat model tenant isolation, identity lifecycle, file uploads, AI prompt injection and media sharing.
2. Verify authorization server-side, not only in UI.
3. Test account switching, backup/restore, conflicts and deletion recovery in disposable environments.
4. Review privacy, consent, retention, deletion and incident-response controls.
5. No production release until all critical gates pass and the owner explicitly authorizes release.

## Dependency map

- Core identity, tenancy and authorization underpin every school-facing module.
- Teacher workspace is the first end-to-end product workflow and should precede broad AI/media integration.
- Media generation depends on resource rights, private storage, provenance and human approval.
- Multilingual quality depends on locale-aware data, curriculum terminology and educator validation.
- Assessment and learner support depend on strict role scopes and child-protection review.
- Analytics depends on valid assessment data and bias/interpretation safeguards.
- Sync depends on verified identity, conflict semantics, deletion recovery, backup/restore and real platform policy tests.

## Release gates and non-negotiable boundaries

- No merge of PR #30 without explicit owner approval.
- No production deployment or public publication without explicit owner approval.
- No production database/schema/permission changes without explicit owner approval.
- No paid infrastructure without explicit owner approval.
- No use of real student-identifiable data in prototype testing.
- No public student photos, voices or classroom recordings without documented authority and consent.
- No AI-only grading, discipline, placement or other high-stakes learner decisions.
- Never describe a design document or local prototype as a production feature.

## Evidence ledger — 2026-12-06

1. `SEM_TEACHER_WORKSPACE_ARCHITECTURE.md` — architecture proposal, committed on this documentation branch.
2. `SEM_TEACHER_WORKSPACE_CURRENT_STATE_AUDIT.md` — verified inspection of `teacher-assistant-mvp/index.html` on `main`; includes scope limitations and a concrete import/rendering security finding.
3. PR #30 — still open, draft and unmerged at the last live check in this session. Do not assume its head SHA or CI status remains unchanged; re-fetch before further sync work.
4. `main` commit inspected for this audit: `03e5093484bc114c405666cb1e3ccd680f1e1fa8`.
5. The two ZIP archives are present in the main-branch tree but were not unpacked during this audit; their contents remain unknown.

## Change management

Every new idea is a candidate requirement, not an automatic implementation. Evaluate user value, alignment, feasibility, privacy/security impact, cost, dependencies and maintenance burden. Record accepted ideas in the relevant workstream, version the decision and update this roadmap. Preserve existing repository work and avoid destructive rewrites.


## Latest verified implementation update — 2026-12-06

### Teacher planner hardening branch

- Isolated branch: `sem-teacher-planner-hardening`
- Verified branch head: `37334676cd19d85b0d36cccbb2df0e4d51a781e5`
- Updated local-only planner file: `teacher-assistant-mvp/index.html`
- Added regression suite: `teacher-assistant-mvp/sem-planner-backup-validation.test.cjs`
- Dynamic plan-card actions now use delegated event handling and validated `data-id` values rather than interpolating IDs into inline JavaScript.
- New exports use schema version 1; imports retain legacy-array compatibility and allowlist fields, validate IDs, lengths, duration, status, duplicate IDs, and record count.
- Import enforces a 2 MB file limit and persists the merged collection before changing in-memory state, so a storage failure does not partially mutate the current session.
- Six Node regression tests passed locally; a separate execution against the live branch's embedded validator passed ten validation cases and JavaScript syntax compilation.
- No cloud sync, production database, permissions, merge, or deployment changes were made.
- This branch remains isolated and is not merged. PR #30 was rechecked on 2026-12-06: open, draft, not merged.

### Archive inspection and cloud prototype security review

Both root ZIP archives were decoded and their complete file contents inspected in memory without modifying the archives.

- `SEM-Studio-Online.zip`: one README and one 26.5 KB single-page Supabase-connected HTML prototype.
- `SEM-Video-Studio-Starter.zip`: six documentation/script files covering architecture, workflow, assets, production checklist and the English Episode 001 narration. It contains no generated video, portrait asset or reviewed translations.
- Detailed static findings are recorded in `SEM_CLOUD_PROTOTYPE_SECURITY_REVIEW.md`.

**Release blockers for the cloud prototype:**
1. Critical: browser-global localStorage data can be uploaded to a different signed-in account when that account's cloud workspace is empty.
2. Critical: backup import deletes all existing cloud rows before full validation and replacement, without an atomic transaction or rollback.
3. Critical: Supabase schema, grants and RLS policies are absent from the ZIP and have not been independently verified.
4. High: deletes are not consistently reconciled; concurrent saves during an active sync can be skipped; approval status has no role-based reviewer or audit event.
5. Medium: Supabase JS dependency is loaded from a floating major-version CDN URL.

Do not deploy this prototype or enter real school, teacher or learner data until the critical findings are remediated and cross-account/RLS tests pass. The review was static only; no live Supabase project was queried or changed.

### Next implementation priorities

1. Design and test account-scoped local cache isolation, including sign-out, account switching and empty-cloud onboarding.
2. Replace destructive backup import with strict versioned validation, preview, snapshot, atomic restore and rollback.
3. Obtain a read-only review of the actual Supabase schema, grants, RLS and Auth configuration; then add synthetic cross-user denial tests.
4. Fix sync coalescing and deletion reconciliation for every resource type.
5. Add browser-level planner regression tests and continue teacher workspace implementation only on isolated branches.



### Existing branch and PR reconciliation — 2026-12-06

- Added `SEM_EXISTING_BRANCH_AND_PR_RECONCILIATION.md`, mapping open PRs, feature-branch dependencies, overlapping work and safe integration order.
- `main` is still the stable minimal baseline. The broader MVP/template/DOCX work is on draft PR #2; it is a leading candidate foundation, not an adopted or released base.
- Local planner XSS work already exists in PR #4; cloud/local browser security tests exist in PR #15. The separate `sem-teacher-planner-hardening` branch overlaps those fixes and should not be opened as a duplicate PR. Its stricter versioned backup validation is a candidate to reconcile into the existing work.
- PR #22 adds explicit legacy-workspace import consent and account-scoped browser storage; PR #29 adds sync coalescing on top of that branch. Both are open drafts, not released.
- PR #27 includes a recovered historical migration and documented RLS baseline; the live Supabase project was not queried in this review, so current live policies remain unverified.
- PRs #24–30 form dependent conflict/outbox/server-contract work. Keep them isolated until disposable database, RLS, conflict, deletion and recovery tests pass. PR #30 remains unmerged.
- The root ZIP archives remain unchanged and do not inherit fixes made in feature-branch source files.

### Canonical foundation decision

No current branch is approved as the production source of truth. `sem-development` is the richest existing working line for teacher templates and DOCX parser research, but it is 368 commits ahead and 7 behind `main` (diverged); do not merge it wholesale. PR #16 adds the actual template builder on that line, while PR #21/#27 add recovered Supabase schema evidence and mapping. PR #2 is a separate documentation baseline from `main`, not the source of the template builder. Preserve `main` as the stable baseline, review selected work in small slices, and consolidate security/account-isolation fixes into existing PR work rather than creating duplicate branches.


### Focused verification of existing mitigation branches

- PR #22 account-scoped storage helper: 6/6 synthetic scenarios passed in this review.
- PR #29 sync-coalescing function: 3/3 synthetic scenarios passed in this review.
- These checks exercised the actual extracted branch functions but are not full CI/browser runs and do not verify live Supabase authorization.
- PR #29 remains a reliability improvement only; it does not solve revision conflicts, offline durability, tombstone deletion or server-authoritative sync.


### Template-builder prototype review

- The cumulative `sem-sync-schema-mapping-review` branch contains `teacher-assistant-mvp/template-builder.html` and a Playwright suite with 21 named scenarios.
- The UI explicitly supports TXT, Markdown and CSV in-browser only (1 MB limit); DOCX remains a separate parser pilot and is not enabled in the UI. PDF, XLSX, PPTX, ODT, RTF, HTML, OCR and exact-layout export are planned, not implemented.
- Static inspection passed JavaScript syntax, no inline event-handler attributes, no `innerHTML` assignment, text-only rendering, 1 MB size cap and no network fetch in the builder script. The 21 Playwright tests were inspected but not executed in this review.
- Keep the builder local-only and use synthetic/non-confidential data until account/workspace isolation and server-side storage are ready.


### Latest PR and CI snapshot — 2026-12-06

- PRs #4, #15, #16, #17, #22, #27, #29 and #30 were re-fetched; all remain open, draft and unmerged.
- PR #15 dynamic-handler security check: success.
- PR #16 DOCX parser runtime, template builder and template-builder browser checks: all success.
- PR #22 legacy workspace consent check: success.
- PR #29 legacy-consent and sync-coalescing checks: both success.
- PR #30 current head `9082cf8b2f6c16fec5a4c3309edba4e9927c9d22`: all seven workflows succeeded (migration preview, session fence, conflict resolution, outbox core, browser safety, disposable PostgreSQL sync contract and durable IndexedDB outbox).
- PR #4 and #27 have no workflow runs associated with their current heads.
- A successful workflow validates only its own test scope; it does not authorize merging, deployment or production use. PR #30 remains unmerged and is not to be merged without explicit approval.


### Main versus sem-development reconciliation detail

The seven-commit divergence was inspected at file level. The net main-side additions include `SEM_SYNC_OUTBOX_RISK_REGISTER.md`, which must be preserved if integrating the development line. The `sem-development` planner already uses delegated data-action controls; `main` currently has the older inline-handler renderer. Preserve the safer development-branch renderer when reconciling. The compare history also includes XML guard changes followed by reverts, so integration must be based on the final tree, not commit-message assumptions.


### Teacher-template and DOCX integration audit — 2026-12-06

- Re-fetched the current `sem-development` and `sem-sync-schema-mapping-review` trees. Both expose the same template-builder and DOCX pilot paths; the latter is a cumulative review branch, not an independently releasable DOCX feature.
- Re-fetched PR #16 metadata: it is an eight-file focused change based on `sem-development` at `e4310b2`, with template builder, parser/browser tests, two workflows and the import architecture. Its current head `d9ef313` has three completed successful workflows (DOCX parser runtime, template builder, template-builder browser). These checks cover their named scopes only.
- Re-fetched PR #17: it adds only the template-builder release checklist and is based on PR #16's head. Keep it as a QA/documentation dependency rather than mixing it into the first code review.
- The template builder is a local-browser prototype: TXT, Markdown and CSV are enabled, JSON template backup is supported, teacher review/confirmation is required, and localStorage is used. It does not provide cloud storage, organization sharing, access control, or multi-device sync. The in-browser source-file cap is 1 MiB; the JSON template-backup cap is 256 KiB.
- The builder's own notice accurately states that DOCX is not enabled in its upload UI. PDF, XLSX, PPTX, ODT, RTF, HTML, OCR and exact-layout export remain planned, not implemented.
- DOCX runtime review confirms 10 MiB input, 15-second default worker timeout and bounded V8 heap settings; ZIP preflight rejects ZIP64, encryption, duplicate names, unsafe paths, symlinks, oversized expansion and excessive compression ratios. The worker thread is explicitly not an OS sandbox. The restricted Docker invocation uses non-root, read-only, no-network and resource limits, but this is a CI/pilot path, not a hosted upload service.
- The DOCX XML security review explicitly keeps parser components development-only and not approved for untrusted production uploads. Retain this boundary; do not enable DOCX upload or add the parser dependency to production dependencies until adversarial differential tests, representative real Word/LibreOffice fixtures, independent security review and hosted isolation gates are met.
- Recommended integration sequence: (1) reconcile planner renderer/import safety in existing #4/#15 work; (2) review and test #16 as a discrete local-only teacher-template feature, with #17 release checklist; (3) separately verify live Supabase state read-only before any cloud/workspace integration; (4) keep #22/#29 account migration/sync safeguards in their dependent chain; (5) keep DOCX isolated and disabled until all parser release gates are met.
- No merge, deployment, publishing, production database change or paid infrastructure action was performed.


### Planner import-hardening integration candidate — 2026-12-06

- Re-reviewed PR #4's current local planner source: imported plan IDs are now rendered through escaped `data-id` attributes and delegated actions; remaining inline handlers are static page controls. The JSON import still has no file-size/schema/field/record limits and accepts arbitrary object properties.
- Re-reviewed PR #15's current cloud prototype source: dynamic plan-removal and approval-status controls use escaped data attributes and a delegated listener; the inspected page has no remaining inline `onclick` attributes. Rendered lists still use `innerHTML`, so preserve escaping discipline and browser regression tests for every dynamic sink.
- Re-reviewed the existing `sem-teacher-planner-hardening` branch as a candidate port, not a merge. It validates version-1 and legacy backups; caps input at 2 MiB, records at 1,000 and fields at 12,000 characters; allowlists fields; validates IDs, duplicates, duration and status; and has six focused Node tests. Those tests were inspected but not executed in this audit.
- Recommended next code slice: port the strict backup parser/normalizer into PR #4's safe renderer, then add browser tests for file limits, malformed backups, duplicate IDs, quota/write failures and merge behavior. Do not merge the hardening branch wholesale or create a duplicate PR.
- The cloud prototype's `Approved` status remains a local label, not authenticated reviewer authorization or an auditable server-side approval event.


### Follow-up verification and migration-lease review — 2026-12-06

- Re-fetched PR #4, PR #15, PR #33 and the planner backup-validation branch. PR #4 remains open/draft and changes only `teacher-assistant-mvp/index.html`; its base is `main` and its head is `9e301c2`. PR #15 remains open/draft, based on `sem-fix-template-json-ci-tests`, and changes the separate cloud prototype plus local/cloud security tests and workflow. PR #33 remains open/draft and is an isolated migration-lease adapter based on `sem-migration-recovery-state-machine`.
- The current `sem-planner-backup-validation-integration` head is `309db7a`, based directly on PR #4's head `9e301c2`. It is therefore a focused follow-on candidate for PR #4, not an independent duplicate security PR. The branch includes the strict local backup parser/import flow, a Node VM interaction harness and a dedicated workflow. Do not wholesale merge or retarget without checking the exact base/dependency graph.
- **Corrected test evidence:** workflow run [47633779543](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47633779543) succeeded on commit `df4a44a` and its log explicitly reports **7 interaction tests passed, 0 failed**. The branch's current head `309db7a` is a later workflow-trigger commit; the successful run was not executed against that exact head. Do not report 19 tests from this run. The test file inspected contains seven import-interaction scenarios; parser constraints are exercised through the actual import handler, but a separate 12-case parser unit suite was not found in the inspected test file.
- PR #15's local planner browser test already covers malicious imported IDs for Open/Delete. Its cloud-prototype tests are complementary and target a different application file. Preserve both browser coverage and the new import validation tests when reconciling.
- PR #33's adapter uses a dedicated `sem-migration-lease-prototype-` IndexedDB database namespace and separate lease/stage stores. Its own design note explicitly disclaims authentication/authorization and production integration. Its latest migration-lease CI attempts were cancelled; the related outbox workflow was also cancelled before test execution. Treat PR #33 as **not yet verified**, keep it draft and isolated, and do not connect it to PR #30, PR #32, sign-in, workspace data or Supabase.
- No PR was merged, retargeted or deployed. No production Supabase or paid infrastructure was touched.
