# Smart Education Media (SEM) — Master Product & Engineering Roadmap

**Status:** Draft for owner review · **Version:** 0.1 · **Updated:** 2026-12-07  
**Product principle:** teacher-first, multilingual, evidence-informed, privacy-conscious, human-approved.

## 1. Vision

Smart Education Media (SEM) is a multilingual education and media platform that helps teachers, schools, learners and families create, understand, teach, assess and share high-quality learning experiences.

SEM is a flexible teaching assistant and professional partner—not a replacement for teachers and not a system that imposes one teaching method. It respects each teacher's professional judgment, teaching style, subject, language, culture, curriculum and classroom context.

The product combines:
1. A teacher workspace for lesson planning, differentiation, activities, assessment, feedback, reflection, communication and administration.
2. Learning-material transformation from teacher-provided textbooks and resources into explanations, visuals, videos, stories, narration, drama, quizzes and differentiated exercises.
3. An AI media studio for scripting, storyboarding, generation, editing, localization, review and approval.
4. Multilingual education, initially English, Afaan Oromoo and Amharic, with Tigrigna and other languages as later expansions.
5. School administration and assessment tools.
6. Approved distribution to SEM channels and school-controlled destinations.

Brand line: **LEARN • LAUGH • GROW**.

## 2. Non-negotiable product principles

- **Teacher agency:** AI suggestions are optional; teachers can edit, reject or replace them.
- **Pedagogical quality:** age-appropriate, curriculum-aware, accessible and evidence-informed. Distinguish established evidence from suggestions and uncertain claims.
- **Human approval:** generated content remains Draft until an authorized reviewer approves it. No unattended public publishing.
- **Language parity:** Afaan Oromoo and Amharic are first-class languages, not low-quality afterthoughts. Use human review for terminology, spelling, register and cultural context.
- **Learner protection:** minimize children's personal data; age-appropriate experiences, role-based access and guardian/school oversight.
- **Privacy and ownership:** teachers and schools control their content and data. Do not use private school or learner data for public examples or model training without informed authorization.
- **Accessibility:** keyboard support, readable typography, captions/transcripts, alternative text, low-bandwidth modes and mobile-friendly interfaces.
- **Offline resilience:** preserve local work and clearly communicate unsynced status; never imply browser storage is a permanent backup.
- **Security by design:** server-side authorization is authoritative. Client account IDs, local partitions and browser storage are not authorization boundaries.
- **Traceability:** preserve sources, creators/editors, approvals, versions, language and publication history.
- **Reversible change:** migrations and updates are versioned, tested, observable and recoverable. Never delete legacy data without an approved recovery plan.
- **Cost discipline:** prefer free/open-source tools where practical; no paid service, production deployment or irreversible operation without owner approval.

## 3. Users and roles

| Role | Main needs | Access boundary |
|---|---|---|
| Platform owner / SEM administrator | Configuration, policy, integrations, audit and operations | Platform-wide, strongly protected |
| School administrator | School profile, staff, classes, timetable, assessment and parent communication | One school tenant |
| Teacher | Teaching assistant, plans, learning materials, assessments and media drafts | Own workspace and assigned classes |
| Media/editorial reviewer | Script, media and localization review; approval and scheduling | Assigned content and language scope |
| Learner | Age-appropriate resources, assignments and feedback | Own profile and authorized class resources |
| Parent / guardian | Child's approved progress and school communication | Linked child/children only |
| Translator / language reviewer | Translation, terminology and cultural quality review | Assigned content/language only |

Tenant isolation must be enforced by server/database rules, not by hiding browser controls. One school must not see another school's learners, teachers or records.

## 4. Product modules

### 4.1 Teacher Assistant
- **MVP specification:** [SEM Teacher Assistant MVP — product and acceptance specification](docs/product/TEACHER_ASSISTANT_MVP_SPEC.md) (PR #40, Draft; defines pilot scope, screens, acceptance criteria, privacy defaults and release gates).
- Lesson plans by grade, subject, outcomes, time and available resources.
- Differentiation by readiness, language, pace, accessibility and classroom context.
- Activities, demonstrations, discussion prompts, projects and formative checks.
- Assessment authoring, answer keys, rubrics, feedback and item analysis.
- Reflection, peer observation and professional learning.
- Communication, notices and reusable templates.
- Import teacher-provided resources with source/title/page references.

**Acceptance:** teachers can inspect, edit and export every generated plan; assumptions are visible; curriculum citations and learner facts are never invented.

### 4.2 Learning-material transformation
Inputs: teacher-authored text, documents, presentations, images and approved textbook extracts.  
Outputs: explanations, lesson sequences, narrated slides, videos, diagrams, visual/3D explanations, stories, drama, audio, quizzes and revision sheets.

Controls: source/page tracking; distinguish facts from creative dramatization; teacher review before classroom use; age, accessibility, language and copyright checks. Do not reproduce copyrighted textbook chapters or third-party media beyond permitted use.

### 4.3 AI media studio
Workflow: project brief → script/storyboard → narration/visuals/animation/captions → preview and language variants → quality checks → human review → approval → schedule/export → publication audit.

Content lifecycle: **Idea → Draft → Generated → Needs review → Approved → Scheduled → Published → Archived**. Rejected items retain reviewer feedback and prior versions.

Approval is required per content item and destination. Generation success never implies publication approval.

### 4.4 Multilingual services
Initial languages: English, Afaan Oromoo and Amharic. Tigrigna is a planned expansion, not a claim of current support.

- Approved terminology glossaries by subject and grade.
- Linked source/target versions, not overwritten text.
- Human review for terminology, dialect/register and cultural context.
- Meaning, learning objective and age-level parity across translations.
- Language-specific font, diacritic, search, sorting, PDF, subtitle and voice tests.
- Language-specific reviewer and correction status.

### 4.5 School administration and assessment
Planned: school/year/term/grade/class/subject setup; staff roles and workload; timetable; student enrollment and attendance; assessments, marks, results and item analysis; teacher observation and professional development; parent/guardian portal; aggregate dashboards with privacy thresholds.

This is not automatically an official EMIS replacement. Confirm applicable Ethiopian education rules and school policy before treating SEM records as official.

### 4.6 Media distribution
- Language playlists, series and episode numbering.
- Destination-specific formats, captions, thumbnails and descriptions.
- Separate export/publish permissions for YouTube, TikTok, Facebook, Instagram and school channels.
- Credentials via secure provider authorization; never in local workspace JSON or browser-visible records.
- Publication audit, correction and takedown workflow.

## 5. Target technical architecture

This is a target design, not a claim that all components exist.

### Proposed architecture decision records

These are proposals for owner/security review, not approved production policy:

- [ADR 0001 — Tenant identity and authorization](docs/adr/0001-tenant-identity-and-authorization.md)
- [ADR 0002 — Offline workspace and synchronization boundaries](docs/adr/0002-offline-workspace-and-sync-boundaries.md)
- [ADR 0003 — Media generation and human approval lifecycle](docs/adr/0003-media-generation-and-approval-lifecycle.md)
- [ADR 0004 — AI media job orchestration, reliability and cost controls](docs/adr/0004-ai-media-job-orchestration.md) (PR #42, Draft proposal)


| Layer | Responsibility | Boundary |
|---|---|---|
| Web/PWA client | Teacher, school, learner and parent interfaces | Browser data is untrusted |
| Local workspace | Drafts, cache and offline queue | Local account key is partitioning only |
| Identity/session | Sign-in, session lifecycle and role resolution | Server verifies identity; fence stale requests |
| Application API | Tenant-aware business operations | Validate requests; derive owner from session |
| Database | Tenant-scoped records, versions, approvals and audit | RLS plus least-privilege grants |
| Sync service | Idempotency, revisions/CAS, tombstones and retry | Server is authoritative |
| Media storage | Approved assets, derivatives and captions | Signed access and rights metadata |
| AI adapters | Script, translation, voice, image and video generation | Provider abstraction, data minimization and cost controls |
| Job orchestration | Long-running generation and rendering | Retry, timeout, cancellation, quotas and observability |
| Quality/review | Content checks and human approval | No public release without authorized approval |
| Analytics | Operational and learning-quality measures | Aggregate/minimize personal data |

### Data domains to design
Identity and tenant membership; schools and curriculum; teachers and classes; learners and guardians; attendance and assessments; source materials and licenses; media projects/assets/translations/captions; review and approval; publication; sync operations/revisions/tombstones; language glossaries and provider configuration.

Do not create production tables or alter Supabase policies/grants through this roadmap. Each schema change needs a separately reviewed migration, rollback and test plan.

### Offline and sync boundaries
- Keep the current direct Supabase write path distinct from the isolated IndexedDB outbox prototype.
- Do not connect the outbox to production until server idempotency, CAS, tombstone, ownership and authorization gates pass.
- Every mutation is scoped to the authenticated tenant/owner on the server.
- Persist local changes before network attempts; show unsynced/retrying/blocked/failed states.
- Never infer deletion from an item missing in a collection snapshot.
- A local lease coordinates tabs only; it cannot authorize remote actions or prove ownership.
- Backup import validates the complete file before mutation, requires confirmation and preserves local data when cloud sync fails.

## 6. Current verified project state (2026-12-06)

Status terms: **Implemented in repository**, **CI verified**, **Draft/isolated**, **Planned**. A green test is not production approval.

| Area | Evidence | Status / limitation |
|---|---|---|
| Default repository | Brand-asset guidance, starter archives, teacher-assistant MVP and sync risk register on `main` | No consolidated master roadmap was present when this document was started |
| Teacher workspace | SEM Studio prototype manages episodes/scripts, content plans and media; local browser storage and direct Supabase sync exist in development work | Prototype, not a complete school platform |
| Teacher Assistant MVP specification | PR #40 defines product acceptance and a four-slice manual-first implementation backlog | Draft documentation only; no application implementation or learner-data pilot authorization |
| Session lifecycle | Session-fence work and cross-browser tests documented in risk register/development branches | Mocked browser tests do not prove server authorization |
| Durable IndexedDB outbox | PR #30 | Draft, isolated, unmerged; not production-integrated |
| Migration recovery | PR #32 | Draft, isolated, unmerged |
| Migration lease | PR #33 | Draft, isolated, unmerged; browser clock remains untrusted |
| Dynamic handler security | PR #34 and PR #15 | Draft branches; preserve prerequisite stack |
| Backup import validation | PR #36; exact-head PR CI passed on `c90d6b4df2e14a742ee434b3c33b9805c144936d` | Draft, unmerged; validates current browser backup only; top-level record field-count follow-up is isolated in PR #41 and its latest head has no reported CI runs/status checks yet |
| Prerequisite test repair | PR #11; exact head `cebac2bbfff279ef8f3345e7f746454e94bc851a` has `docx-runtime` and `syntax` checks green (rechecked 2026-12-06) | Draft/open; dependent security work must retain its dependency and human review is still required |
| Production Supabase | Four existing SEM content tables reviewed read-only; broader-than-needed grants/default function privileges and leaked-password warning documented in risk register | No production changes authorized or applied |
| AI media pipeline | Workflow and requirements defined; ADR #42 proposes job state, idempotency, leases, retries, cancellation, cost controls and provider-data boundaries | Planned; PR #42 is documentation-only; no verified production job pipeline |
| Localization QA | English, Afaan Oromoo and Amharic required initially | Planned; needs glossary, reviewers and parity tests |
| School administration | KG–Grade 8 requirements captured | Planned; no production SIS claim |
| Parent/learner portals | Roles and safeguards defined here | Planned |
| Automated publishing | Approval-first requirement defined | Planned; no unattended publishing authorized |

PRs #11, #15, #30, #32, #33, #34, #36, #39, #40, #41 and #42 must remain Draft/unmerged unless separately reviewed and explicitly authorized.

## 7. Prioritized roadmap

### Phase 0 — Governance and architecture baseline
- [ ] Owner review of this roadmap and priority order.
- [ ] Architecture decision records for identity, tenancy, storage, sync, media jobs and approvals.
- [ ] Dependency map for stacked PRs and prerequisite branches.
- [ ] Consolidated risk register and security/privacy data inventory.
- [ ] Role matrix and tenant-boundary threat model.
- [ ] Definition of done covering tests, accessibility, localization, privacy, docs and rollback.
- [ ] Release checklist and change log.

**Exit:** owner-reviewed architecture; clear prototype/production boundaries.

### Phase 1 — Stabilize the teacher workspace
- [ ] Complete backup-import validation and human review; assess PR #41's top-level field-count hardening separately after exact-head CI evidence is available.
- [ ] Finish dynamic-handler and import security review on the correct prerequisite branch.
- [ ] Regression tests for local save, cloud-sync failure, session changes and reload.
- [ ] Improve unsynced-state and retry messaging.
- [ ] Review record schemas and version compatibility.
- [ ] Accessible forms, keyboard navigation and responsive layouts.
- [ ] Safe export/restore documentation and teacher feedback workflow.

**Exit:** exact-head CI green, human review complete, limitations documented; no production sync cutover.

### Phase 2 — Teacher Assistant MVP
- [ ] Lesson planning by grade, subject, outcome, duration and resources.
- [ ] Differentiation and inclusive activity suggestions.
- [ ] Assessment/question generation with answer keys and rubrics.
- [ ] Feedback and reflection tools.
- [ ] Source references for uploaded curriculum materials.
- [ ] Printable/editable exports.
- [ ] Small consenting teacher pilot and pedagogical feedback.

**Exit:** teacher can independently review/edit/export; language/accessibility checks pass; basic planning does not require learner data.

### Phase 3 — AI media studio MVP
- [ ] Project/script/storyboard model and version history.
- [ ] Review proposed ADR #42 and settle job limits, cost approvals, retention and allowed provider data classes before implementation.
- [ ] Asset library with rights, source and consent metadata.
- [ ] Provider adapters for text, translation, voice, image and video.
- [ ] Async generation job state, retry, timeout, cancellation and cost limits.
- [ ] Preview, captions, transcript and language variants.
- [ ] Factual, pedagogical, brand and accessibility review.
- [ ] Role-based approval and publication audit.
- [ ] Export package for manual publishing before direct platform API integration.

**Exit:** generated media remains private until approved; failure/retry and cost controls are tested; rights/consent are recorded.

### Phase 4 — Multilingual quality
- [ ] Subject/grade glossaries and human reviewer workflow.
- [ ] Translation memory and linked source/target versions.
- [ ] Language-specific typography, search, sorting, captions and voice QA.
- [ ] Cultural and age-appropriateness review.
- [ ] Translation regression corpus and parity dashboards.
- [ ] Consider Tigrigna after initial-language quality gates pass.

**Exit:** accountable reviewers, measurable quality checks and correction/version process for each language.

### Phase 5 — School administration and assessment
- [ ] School/year/grade/class/subject configuration.
- [ ] Staff directory, role assignments and timetable.
- [ ] Student roster and enrollment with minimum necessary fields.
- [ ] Attendance and assessment records.
- [ ] Results, item analysis and progress reports.
- [ ] Teacher observation and professional-development records.
- [ ] Parent/guardian access and school notices.
- [ ] Export, retention, correction and deletion policies.
- [ ] Ethiopian regulatory and official EMIS compatibility review.

**Exit:** independent tenant-isolation tests, data-protection review, guardian access tests and school pilot approval.

### Phase 6 — Publishing and distribution
- [ ] Destination-specific publishing adapters.
- [ ] Secure OAuth/credential handling outside browser-visible records.
- [ ] Per-item/per-destination approval and scheduling.
- [ ] Caption, thumbnail, title, description and language validation.
- [ ] Publication status reconciliation and failure recovery.
- [ ] Correction, unpublish and takedown workflow.
- [ ] Privacy-safe aggregated analytics.

**Exit:** no publishing without approval; credentials protected; actions auditable and reversible where platforms permit.

### Phase 7 — Scale and continuous improvement
- [ ] Observability, service objectives and incident response.
- [ ] Performance and low-bandwidth optimization.
- [ ] Backup/restore drills and disaster recovery.
- [ ] Curriculum updates and content freshness review.
- [ ] Open standards and interoperability review.
- [ ] Model/provider evaluation, safety testing and cost governance.
- [ ] External accessibility, security and pedagogical review.
- [ ] Controlled expansion to more regions, subjects and languages.

**Exit:** operational owner, support model, incident procedures, tested recovery and sustainable costs.

## 8. Cross-cutting release gates

| Dimension | Required evidence |
|---|---|
| Functional | Unit/integration tests for expected and failure paths |
| Security | Threat review, validation, output encoding, authorization and dependency checks |
| Privacy | Data inventory, minimization, purpose, retention, consent and access boundaries |
| Education | Curriculum alignment, learning objective, age appropriateness and teacher review |
| Localization | Human review, terminology consistency and script/font testing |
| Accessibility | Keyboard, contrast, captions, transcript, screen-reader and mobile checks |
| Reliability | Offline/reconnect, retries, idempotency, recovery and backup tests |
| Operations | Logging, metrics, support ownership, rollback and incident playbook |
| Cost | Per-job/provider visibility, quotas and owner approval for paid services |
| Governance | Versioned decision, human approval and documented limitations |

A green CI workflow does not prove production authorization, legal compliance, data residency or real-world storage resilience.

## 9. Principal risks and mitigations

1. **Prototype mistaken for production:** label branch/PR status and block deployment until gates pass.
2. **Cross-school data exposure:** server-derived tenant identity, RLS, least-privilege grants and adversarial cross-tenant tests.
3. **Loss of offline work:** local-first save, visible sync state, export guidance, durable retry and tested restore.
4. **Duplicate/stale writes:** idempotency receipts, revision/CAS, tombstones and conflict review.
5. **Unsafe AI content:** source provenance, teacher review, age/language checks and correction history.
6. **Language-quality gaps:** human reviewers, glossaries, parity metrics and correction workflow.
7. **Child privacy risk:** data minimization, guardian/school controls, restricted access and retention policy.
8. **Copyright/consent:** rights metadata, source tracking, approved assets and takedown process.
9. **Uncontrolled AI costs:** provider abstraction, budgets, quotas, cancellation and approval.
10. **Unattended publication:** mandatory authorized approval and auditable destination-specific publishing.
11. **Vendor dependence:** exportable formats, open standards, provider adapters and exit strategy.
12. **Operational complexity:** staged pilots, support ownership, monitoring and reversible releases.

## 10. Governance and working method

- This roadmap is living; update it when requirements, evidence, dependencies or risks change.
- Keep architecture decision records for consequential choices.
- Status each item: **Planned**, **In progress**, **Implemented**, **CI verified**, **Reviewed**, **Production approved**.
- Never mark Production approved based only on CI.
- Each PR has one scope, base branch, tests, limitations and rollback considerations.
- Stacked PRs identify prerequisites; do not create duplicate security fixes on parallel branches.
- Preserve repository history and user data; prefer additive migrations and copy-before-delete.
- Scheduled checks are periodic, not continuous 24/7 execution.
- Human approval is required for production schema/auth/grant changes, paid infrastructure, deployments, public publishing, irreversible migrations and material changes to student data.

## 11. Immediate next actions

1. Complete human review of PR #36 backup validation and its documented limitations.
2. Run and review exact-head CI for PR #41's 100-field-per-record limit; do not treat absent workflow runs as a pass.
3. Keep PR #36 stacked on PR #15 and retain PR #11 as the upstream prerequisite.
4. Resolve the PR #11 → PR #15 dependency through review; no automatic merge.
5. Review PR #15's import validation and local-save/cloud-failure evidence.
6. Review the Teacher Assistant MVP specification and four-slice backlog in PR #40; keep the first pilot free of learner personal data.
7. Review ADR #42 before selecting AI providers or implementing asynchronous media jobs.
8. Keep IndexedDB outbox and migration prototypes isolated until server-side and production security gates are approved.

## 12. Owner decisions still open

This roadmap does not decide these on the owner's behalf:
- Initial focus: individual teacher product, school product or combined rollout.
- Whether public media approval requires one or two reviewers and which roles can approve.
- Curriculum editions and official standards for the first pilot.
- Acceptable AI/media providers after privacy, licensing, quality and cost review.
- Hosting region, data residency and retention rules for school/learner data.
- Whether/when to add direct publishing integrations rather than manual export.
- Whether Tigrigna is the first localization expansion.

Until approved, use conservative defaults: teacher-controlled workspace, school isolation, minimum learner data, manual export, human approval and no production migration.


## 13. Teacher Assistant multilingual QA proposal

PR #40 now includes a proposed multilingual QA plan for English, Afaan Oromoo and Amharic:
- Build a permissioned, versioned evaluation set from synthetic or approved teacher material; exclude identifiable learner records.
- Review meaning fidelity, grammar/naturalness, subject terminology, grade suitability, assessment integrity, contextual fit, script/rendering and source fidelity.
- Use fluent language reviewers and subject reviewers, record disagreements and corrections, and retain reproducible evaluation-set versions.
- Report results separately by language, subject, grade band and task type; do not hide weak results inside a combined average.
- Block the affected task/language on critical errors; require targeted correction and regression for major errors.
- Set numerical pass thresholds only after baseline calibration by the owner and language leads.
- Re-run a fixed regression subset after prompt, glossary, model, provider or translation-pipeline changes; preserve manual editing and rollback.

This is a proposal and test plan, not evidence that the languages or any AI provider have passed validation. PR #40 remains Draft and unmerged for review.


## 14. Teacher Assistant local planner security follow-up

PR #43 isolates a concrete security fix for the first local lesson-planner prototype. The existing Open/Delete controls interpolated stored lesson-plan IDs into inline JavaScript handlers. The fix replaces these with escaped data attributes and a delegated handler limited to the explicit `open` and `delete` actions, plus static and Chromium malicious-ID regression tests. Exact head `b2486981f68fbcc44e935dce1fb038a2307ec49a` passed push workflow [47660126654](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47660126654), including both static and Chromium tests. Keep PR #43 Draft and unmerged pending review.


## 15. Teacher Assistant backup-import validation

PR #45 is stacked on the PR #43 planner ID-hardening branch. It adds bounded validation for local lesson-plan backups before confirmation or state mutation: a 5 MiB file ceiling, at most 500 records, known fields, bounded strings, required title/objectives, valid duration/status, bounded IDs, valid timestamps and duplicate-ID rejection. Older records without IDs receive fresh local IDs. The import stages the merged result and persists it before replacing in-memory state. Static and Chromium regression tests cover duplicate-ID rejection without changing saved state and successful legacy import. Latest head `66bcba0152f322e0048a4c643ae63dd9fd0acf7d` includes browser coverage for duplicate-ID rejection, localStorage write failure preservation and valid legacy import. Earlier runs exposed browser dialog synchronization issues; the test now explicitly awaits each dialog and the input reset. Corrected exact-head CI run [47660832774](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47660832774) is queued; do not treat it as validated until it passes. Keep PR #45 Draft and unmerged pending review.


## 16. Teacher Assistant local-storage recovery hardening

PR #62 adds recovery protection to the local Teacher Assistant lesson-planner prototype, stacked on PR #61. Before rendering, the planner validates existing localStorage data with the same bounded backup schema. If stored data is malformed, it preserves the exact raw value, displays a keyboard-focusable alert, blocks save/import/delete operations that could overwrite the original, and keeps export available as a raw recovery copy. A Chromium browser regression seeds malformed data, verifies the planner does not crash, confirms a save cannot overwrite the original, and checks the exported recovery file retains the exact original value.

Exact PR #62 head `03238b98cc54b00b6052f1db371c65bb2ba9c52d` passed both push workflow [47815301856](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47815301856) and pull-request workflow [47815326471](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47815326471), including Chromium installation and the complete Teacher Assistant integration browser suite. PR #62 remains Draft and unmerged; this is local-browser prototype recovery, not a guarantee of permanent browser storage or production backup durability. No cloud sync, learner data, production Supabase, deployment or publishing changes are included.


## 17. Teacher Assistant local-storage write-failure handling

PR #63 extends the local planner's recovery safeguards. Lesson-plan edits and deletions are now staged as candidate lists; the planner writes the candidate to localStorage before replacing the in-memory saved list. If the browser rejects a write (for example, quota exhaustion), the existing saved plans remain unchanged and a keyboard-focusable warning explains how to export, free storage and retry. The browser regression verifies failed edit and delete operations preserve the persisted record, then verifies a successful retry after storage becomes available.

Exact PR #63 head `733e65f59117ef1038618338c466fe8eaf508389` passed push workflow [47816584822](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47816584822) and pull-request workflow [47816596008](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47816596008). Both completed the six-test Chromium integration suite successfully. An earlier test run exposed a dialog synchronization issue in the test itself; the test was corrected and both exact-head runs passed. PR #63 remains Draft and unmerged, stacked on PR #62. This is local-browser prototype behavior only, not production sync or guaranteed permanent storage.


## 18. Teacher Assistant unavailable-storage handling

PR #64 handles a browser storage read failure during planner initialization. The planner now catches access errors rather than aborting script execution, preserves the safe local-only boundary by blocking writes, and disables import/export controls when saved data cannot be read or verified. A keyboard-focusable warning explains that browser storage access must be restored before retrying; the UI does not offer an empty file as though it were a valid recovery backup.

Exact PR #64 head `c5bffac8fe09993cc8b997c951d56e05157bf542` passed push workflow [47817009276](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47817009276) and pull-request workflow [47817035763](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47817035763). Both completed the seven-test Chromium integration suite successfully. PR #64 remains Draft and unmerged, stacked on PR #63. This covers browser storage access failure only; it does not provide production persistence or cloud recovery.

## 19. Teacher Assistant teacher-designed differentiation integration

PR #59 integrates the optional teacher-authored differentiation contract from PR #58 into the local Teacher Assistant lesson planner. Teachers can define flexible lesson variants, optionally link each variant to an existing structured objective, add a teacher note, save/reopen plans, and include the data in local backup export/import. Variants remain lesson options—not learner labels or fixed ability groups. No learner roster, learner IDs, ability inference, automatic assignment, grading or mastery claims are introduced.

A follow-up review found and corrected an objective-reference consistency defect: the planner previously rebuilt objective alignment while parsing differentiation, which could generate a second set of IDs and leave linked variants pointing at IDs absent from the saved plan. The save path now constructs alignment once and passes that same object to differentiation parsing. A regression test saves, reloads and re-saves a variant linked to objective 1, asserting the exact objective ID remains consistent.

- Current PR #59 head: `a3e4e8e53b71f490574a2322d5f42cbe820107ee`.
- Exact-head workflow [47874063995](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47874063995) passed the static integration tests, DOM-backed save/reload/export/import and invalid-import preservation tests, linked-objective ID regression, and differentiation validator tests.
- The harness is DOM-backed; it is not a full Playwright cross-browser test.
- PR #59 remains Draft and unmerged, stacked on PR #58. No cloud sync, production Supabase, learner data, deployment or publishing changes are included.

Next: add full browser-engine coverage for the integrated planner, then complete teacher workflow and accessibility review. Keep the local-only boundary and human teacher control intact.


## 20. Teacher Assistant browser workflow and keyboard accessibility (Dec 8, 2026)

The local Teacher Assistant test stack now includes dedicated Chromium coverage for objective-link persistence, backup recovery and keyboard accessibility. The work remains isolated in Draft pull requests.

- Dependency chain verified by exact commit comparison: PR #64 (733e65f59117ef1038618338c466fe8eaf508389 → c5bffac8fe09993cc8b997c951d56e05157bf542, 3 ahead/0 behind); PR #66 (c5bffac8fe09993cc8b997c951d56e05157bf542 → 6f26fcda4a4e221e7f9ed23189b1309375ee3e2c, 3 ahead/0 behind); PR #67 (6f26fcda4a4e221e7f9ed23189b1309375ee3e2c → 36eeddfc0046bcceaac40c8c9ad811acc38d878f, 2 ahead/0 behind); PR #68 (36eeddfc0046bcceaac40c8c9ad811acc38d878f → 57a23ed2a5c710ec19b3887351eab78a7c7c36c5, 3 ahead/0 behind).
- PR #68 adds a real Chromium keyboard-only tab-order/accessibility regression, keyboard Enter form submission, and keyboard activation of New plan. It also extends the browser workflow to run on the stacked follow-up branch.
- Exact-head PR #68 push browser workflow [48103267376](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103267376), PR browser workflow [48103285371](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103285371), and integration workflow [48103285090](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103285090) report success. Job logs for the dedicated Chromium run completed the browser regression step successfully.
- PR #64, #66, #67 and #68 remain Draft/open/unmerged. The chain is test and local-browser workflow work only; no production sync, learner data, Supabase changes, deployment or publishing.
- PR #69 adds a transient storage-read recovery browser test. Its branch was refreshed without conflicts onto the current PR #68 head `57a23ed2a5c710ec19b3887351eab78a7c7c36c5`; verified head is `7d7f2e41523ff8fc66f4f72c28a4a92ddc56d1bc`, exact compare 5 commits ahead/0 behind, with only the intended browser test and workflow files changed. Exact-head push Chromium workflow [48225193569](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48225193569) and PR workflow [48225202823](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48225202823) both passed; the browser regression reported 12 passed, 0 failed. Keep PR #69 Draft/open/unmerged.

## 21. Teacher Assistant localization foundation (Dec 8, 2026)

PR #65 remains the documentation-only localization design baseline. PR #70 adds a small, separately reviewable technical foundation, stacked on PR #68.

- PR #65 design head: 4f4763237e300489a6ba7ef19861cb3a19aecc8a. It defines separate interfaceLocale, contentLanguage and sourceLanguage concepts, English fallback, UTF-8 resource dictionaries, Unicode preservation and human review gates. It does not implement runtime localization.
- PR #70 head: 0c10b92cb47e894af3c57a5ac5969ba575d73bca; base is PR #68 head 57a23ed2a5c710ec19b3887351eab78a7c7c36c5. The branch compares 15 commits ahead, 0 behind. PR #70 is Draft/open/unmerged.
- The resolver supports allowlisted en, om, am, ti identifiers, English fallback for unknown locales and missing keys, and a separate local preference key sem_teacher_locale_v1. Seven resolver acceptance tests passed in exact-head push workflow [48103941820](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103941820).
- A real Chromium regression was added for Afaan Oromoo, Amharic and Tigrigna lesson text through save, reload and reopen. Exact-head push browser workflow [48103941643](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103941643) and PR browser workflow [48103950504](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103950504) both completed successfully; the dedicated locale resolver acceptance workflows [48103941820](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103941820) and [48103950677](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48103950677) also passed.
- The source-language gap identified during review is addressed in follow-up Draft PR #72, stacked on PR #70. It adds an optional Source material language field while preserving the existing content-language storage key. Exact-head Chromium push and pull-request workflows passed; see section 22.
- Afaan Oromoo, Amharic and Tigrigna resource dictionaries are intentionally empty and marked pending-human-review. No unreviewed educational translations are presented as approved. There is no visible locale selector or translated interface yet.
- No translation API, automatic translation, cloud preference sync, authentication, production Supabase, deployment or publishing is included. Human reviewers and UI integration remain required before claiming multilingual interface support.


## 22. Teacher Assistant content/source language separation (Dec 9, 2026)

Draft PR #72 builds on the localization foundation without claiming a translated interface.

- PR #72: https://github.com/barechafadu29-beep/SEM-video-studio-/pull/72
- Branch: `sem-teacher-assistant-source-language-field`; verified head `7f0c6870e80bbe582d705be37d20d9655afec597`; base PR #70 head `0c10b92cb47e894af3c57a5ac5969ba575d73bca`.
- The existing Working language label is now Content language, with the stored `language` property unchanged for older saved plans. A separate optional Source material language field is stored as `sourceLanguage`.
- Browser coverage includes independent save/reload, backward compatibility for older plans missing `sourceLanguage`, backup export/import preservation, and rejection of unsupported source-language values without changing existing saved plans.
- Exact-head PR Chromium workflow [48218863855](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48218863855) and push Chromium workflow [48218859977](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48218859977) both completed successfully, including the browser regression step.
- PR #72 remains Draft/open/unmerged. No production deployment, cloud sync, AI translation, external API, production Supabase, or paid infrastructure changes.




## 23. Teacher Assistant interface locale UI and parallel source-language stack (Dec 9, 2026)

A follow-up audit found that the visible interface-language selector was implemented separately from PR #72's content/source-language correction. Keep the two parallel branches distinct until a deliberate integration is reviewed; do not merge both stacks blindly.

- Draft PR #71 adds the accessible English / Afaan Oromoo / Amharic / Tigrigna interface selector, persists only the interface preference under `sem_teacher_locale_v1`, loads fixed checked-in resource paths, renders translations through `textContent`, and keeps English visible with an explicit pending-human-review notice for the three non-English dictionaries.
- PR #71 exact head: `4125c813c945878b2532551f5e73ffea6dee9357`; base PR #70 head `0c10b92cb47e894af3c57a5ac5969ba575d73bca`. It remains Draft/open/unmerged.
- Exact-head browser push workflow [48114930092](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48114930092) and PR workflow [48114945309](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48114945309) both completed successfully. The recorded browser suite result is 16/16 passed, 0 failed.
- PR #73 is a parallel source-language implementation stacked on PR #71 (head `c4b7e8cee466d0cc900924f3cb624964c7ded037`) and also has successful exact-head browser push/PR runs [48117257953](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48117257953) and [48117268654](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48117268654). However, comparison against PR #72 head `7f0c6870e80bbe582d705be37d20d9655afec597` shows the two branches diverged from common base `0c10b92cb47e894af3c57a5ac5969ba575d73bca` (24 ahead / 8 behind in the comparison). PR #73 retains the older “Working language” UI contract; PR #72 carries the corrected “Content language” label and separate source-language field.
- Integration recommendation: preserve PR #72's content/source-language semantics and PR #71's interface-locale runtime, but do not retarget or merge the divergent PR #73 without reviewing the complete diff and resolving the language-label contract. A single follow-up integration branch should be based on the selected reviewed dependency chain and receive fresh exact-head Chromium coverage.
- No non-English educational translations are approved by this work. No cloud sync, production Supabase, deployment, publishing, paid infrastructure or production data changes.

### Verification reconciliation (Dec 9, 2026)

- Rechecked the repository and stacked PR refs. The canonical repository is `barechafikadu29-beep/SEM-video-studio-`; the similarly spelled owner `barechafadu29-beep` does not resolve. PR #68 remains Draft/open/unmerged at `57a23ed2a5c710ec19b3887351eab78a7c7c36c5`.
- PR #69 is already refreshed on the exact PR #68 head: `7d7f2e41523ff8fc66f4f72c28a4a92ddc56d1bc`, 5 ahead/0 behind, with only the intended browser-test and workflow files changed. No further rebase was needed. Exact-head PR Chromium run [48225202823](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48225202823) passed; its browser regression step completed successfully (12 tests reported by the PR validation record).
- PR #70's exact head `0c10b92cb47e894af3c57a5ac5969ba575d73bca` has both resolver and real Chromium Unicode round-trip validation passed: resolver PR run [48103950677](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48103950677), resolver push run [48103941820](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48103941820), Chromium PR run [48103950504](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48103950504), and Chromium push run [48103941643](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48103941643). Each relevant job completed successfully, including the browser regression step. PR #70 description was corrected to remove its stale pending-browser status and point to PR #72 for the separate source-language field.
- PR #72's current head is `7f0c6870e80bbe582d705be37d20d9655afec597`. Its exact-head PR Chromium run [48218863855](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48218863855) passed, including the browser regression step. An earlier run [48116402096](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/48116402096) on the superseded earlier head failed only the keyboard accessible-name assertion after the UI label changed from “Working language” to “Content language”; the later exact-head suite includes the corrected accessible-name assertions and passed. Do not treat the earlier failed run as current-head failure or erase it from history.
- PR #72 now verifies distinct content/source language save/reload, legacy records without source language, backup export/import, and invalid source-language import preservation. PR #68/#69/#70/#72 remain Draft/open/unmerged. No production services or data were changed.

## 24. Teacher Assistant language integration (Dec 9, 2026)

Draft PR #74 consolidates the visible interface-locale runtime with the content/source-language field semantics. It supersedes the earlier parallel-branch integration recommendation in section 23 for review purposes; PR #71, #72 and #73 remain open Draft historical branches and are not merged.

- PR #74: https://github.com/barechafikadu29-beep/SEM-video-studio-/pull/74
- Branch: `sem-teacher-assistant-language-integration`; exact current head `8834a49eb0a25bc1af4e1fefd2e6209bf00ff161`; base is PR #70 resolver head `0c10b92cb47e894af3c57a5ac5969ba575d73bca`. Exact comparison: 30 commits ahead, 0 behind; eight changed files.
- Integrates the accessible interface selector and fixed locale resources with a visible **Content language** field and separate optional **Source material language** field. The interface preference remains isolated under `sem_teacher_locale_v1`; existing lesson `language` storage remains unchanged for backward compatibility, while `sourceLanguage` records the source material language.
- Legacy lesson plans/backups without `sourceLanguage` default to empty/not specified. Unsupported source-language values are rejected during import before existing saved plans are changed.
- Exact-current-head push Chromium workflow [48236088132](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48236088132) and PR Chromium workflow [48236093954](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48236093954) both passed. The PR job completed 19/19 browser tests, 0 failures, covering differentiation and backup integration, storage recovery, keyboard accessibility, locale/content isolation, Unicode lesson text, legacy source-language compatibility and invalid-import preservation.
- An initial integration run found a stale keyboard-accessibility assertion that still expected the former “Working language” label. The test was corrected to expect “Content language”; the exact-current-head push and PR workflows then both passed.
- The locale contract was updated to clarify that **Content language** is the user-facing label, while the stored `language` property remains unchanged for compatibility. Afaan Oromoo, Amharic and Tigrigna dictionaries remain empty and pending qualified human review; English fallback is still what users see.
- PR #74 remains Draft/open/unmerged. PRs #71–#73 remain Draft/open/unmerged as parallel historical work. No production Supabase, cloud sync, learner data, deployment, publishing or paid infrastructure changes are included.

Next review gates: human review of the integrated diff, accessibility and localization UX review, and qualified translation review before enabling non-English interface text. Keep all changes Draft/unmerged until owner approval.

## 25. Interface-locale preference recovery feedback (Dec 9, 2026)

PR #74 received a small, tested usability improvement after reviewing the integrated locale runtime.

- If the browser allows the locale selector to work but blocks writes to `sem_teacher_locale_v1`, the selected interface locale still applies during the current page session. The status message now explicitly warns that the choice cannot persist after closing or reloading the page.
- Added a Chromium assertion to the existing storage-failure test. Lesson-plan storage remains independent and saving a lesson continues to work when locale preference storage fails.
- Exact current branch head: `aae36483c234a87fb6c076f8df7186275c2ab793`.
- Exact-head push workflow [48256628467](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48256628467) and PR workflow [48256636713](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48256636713) both passed. Each completed 19/19 Chromium tests, 0 failures.
- PR #74 remains Draft/open/unmerged. No production services or data were changed.


## 26. Teacher-controlled lesson-template adaptation specification (Dec 9, 2026)

A focused design artifact now defines how teachers can bring their own lesson-plan templates into the Teacher Assistant without surrendering control of the format, teaching approach or saved plans.

- Draft PR #76: https://github.com/barechafikadu29-beep/SEM-video-studio-/pull/76
- Branch: `sem-teacher-lesson-template-adapter-spec`; exact head `1f18e0a95bd34b5e495661c0a841d410b2b8d7a1`.
- Base: PR #74 branch `sem-teacher-assistant-language-integration`, exact base SHA `aae36483c234a87fb6c076f8df7186275c2ab793`.
- Exact comparison: one commit ahead, zero behind; one added file, `docs/TEACHER_LESSON_TEMPLATE_ADAPTER_SPEC.md` (139 lines).
- Defines a local-only staged workflow: select, inspect, map, preview, then teacher-approved apply or cancel. Initial formats are UTF-8 TXT, Markdown, CSV, TSV and JSON; PDF, DOCX, XLSX, OCR, AI mapping and cloud processing are deferred.
- Protects existing lesson fields and record IDs, keeps interface locale / content language / source material language distinct, preserves Unicode, and prevents file selection or preview from writing browser storage.
- Defines 17 Chromium acceptance scenarios for parsing, mapping, preview/cancel no-mutation, explicit apply, storage recovery, backup round-trip, Unicode and keyboard accessibility. These tests are implementation gates, not claimed as already run.
- PR #76 is Draft/open/unmerged. It is design-only; no runtime code, production services, learner data, deployment, publishing or paid infrastructure were changed.

Implementation should proceed as a separate focused increment only after this contract is reviewed. All PRs remain unmerged pending owner approval.


## 27. Local lesson-template parser foundation (Dec 9, 2026)

Draft PR #77 implements the first isolated technical layer from the teacher-template adaptation specification.

- PR: https://github.com/barechafikadu29-beep/SEM-video-studio-/pull/77
- Branch: `sem-teacher-template-local-parser`; exact head `b465e689ba231857810ae126766d38f7c665e427`.
- Base: Draft PR #76 specification head `1f18e0a95bd34b5e495661c0a841d410b2b8d7a1`.
- Adds a pure local parser for TXT, Markdown, CSV, TSV and restricted JSON; 1 MiB size limit; fatal UTF-8 decoding; extension/MIME checks; safe string-only JSON structures; and inert formula-like text.
- Adds ten parser tests. Combined exact-head workflow [48260223035](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48260223035) passed **29 tests, 0 failures**, including the existing Chromium planner, localization and source-language regression suites.
- The first run found an invalid CSV fixture in the new formula-inertness test; the fixture was corrected to valid CSV quoting. The subsequent exact-head run passed all tests.
- No parser UI or apply-to-form behavior is included yet. No browser storage is accessed by the parser; no upload, cloud service, production data, Supabase change, deployment or publishing.
- PR #77 remains Draft/open/unmerged.

Next: integrate the parser into a local-only staged browser workflow with preview, explicit mappings, and cancel/no-mutation guarantees. Add real Chromium tests before considering the workflow usable.


## 28. Teacher template mapping and preview UI (Dec 9, 2026)

Draft PR #78 integrates the local parser with a teacher-controlled browser workflow.

- PR: https://github.com/barechafikadu29-beep/SEM-video-studio-/pull/78
- Branch: `sem-teacher-template-adapter-ui`; exact head `d1fff79f6147fb1edc27b28d3cfee43a187f83ee`.
- Base: PR #77 parser head `b465e689ba231857810ae126766d38f7c665e427`.
- Adds file selection, section inspection, explicit one-to-one field mapping, read-only preview, return-to-mapping, cancel, and explicit apply-to-new-draft.
- Applying is enabled only when the lesson form is a blank new draft. Existing plans or unsaved form data block apply. Apply only fills form controls; the teacher reviews and presses Save separately.
- No file upload, localStorage write, translation, automatic objective-link creation, cloud service or production data operation is part of this increment.
- Real Chromium tests cover no-mutation during selection/preview/cancel, explicit apply without save, duplicate mapping rejection, preservation of unsaved form data, unsupported file feedback, and storage-read failure isolation.
- Exact-head push workflow [48262147187](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/48262147187) passed **35/35 combined browser and parser tests**.
- CI found and drove fixes for the new header action's keyboard tab order and a global lexical collision between the parser API name and locale resolver. Parser code is now scoped in an IIFE; the browser regression verifies its exported API before testing the adapter.
- PR #78 remains Draft/open/unmerged and mergeable. PRs #76 and #77 remain Draft/open/unmerged. PR #30 remains open/Draft/unmerged. No production deployment or Supabase changes.

Next: expand browser acceptance for keyboard-only use of the mapping/preview flow, accessibility status/focus, supported CSV/TSV/JSON templates, unsupported target values, and retry behavior. Consider an explicit mapping profile or sample template only after usability review. Keep all PRs Draft/unmerged until owner approval.
