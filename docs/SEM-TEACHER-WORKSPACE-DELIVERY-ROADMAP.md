# SEM Teacher Workspace — Delivery Roadmap

**Document status:** Proposed execution plan for review  
**Product status:** Development prototype; not a released school service  
**Baseline:** `sem-development` at `e4310b2db41618cd30b26133f5f298f1d573da5c`  
**Last updated:** 2026-12-06

This roadmap converts the approved Teacher Assistant requirements into small, testable delivery increments. It is additive: it does not replace the master architecture, teacher-assistant requirements, template-import design, or existing prototypes.

## 1. Product outcome

A teacher should be able to prepare, teach, assess, reflect on and improve a lesson in a workspace that adapts to the teacher's approved planning format, curriculum, subject, grade, language, learner context and teaching approach.

SEM is a teaching partner, not an authority over the teacher. It must not silently impose a pedagogy, invent curriculum requirements, label generated content as evidence-based without sources, or make consequential decisions about learners.

The workspace should progressively support:
- Lesson planning and reusable teacher-owned templates.
- Learning objectives, success criteria, prior knowledge and likely misconceptions.
- Teacher-selected lesson sequence, activities, resources and classroom routines.
- Inclusive differentiation and accessible alternatives.
- Formative assessment, feedback and post-lesson reflection.
- Multilingual authoring and localization, with explicit language/translation review.
- Optional AI assistance that is transparent, editable, source-aware and always teacher-approved.
- Private personal workspaces and, later, explicitly authorized school workspaces.

## 2. Verified baseline and capability truth

The following reflects the inspected `sem-development` requirements and prototype documentation on the baseline date.

| Capability | Verified state | Release interpretation |
|---|---|---|
| Fixed-field lesson planner | Browser-local prototype with create/edit/save/list, independent plan duplication, A4 print layout and JSON backup functions | Prototype only; not cloud or multi-device |
| Working-language selector | English, Afaan Oromoo, Amharic, Tigrigna and other/multilingual metadata | Does not translate the interface or lesson content |
| Template builder | TXT, Markdown and CSV detection, editable review and dynamic form flow | Local prototype; detection requires teacher correction |
| Template JSON portability | Teacher-approved template structure can be exported/imported locally | Not cloud sync or original-file export |
| DOCX processing | Isolated Node parser pilot with synthetic and one genuine LibreOffice fixture | Not enabled in browser upload; not production upload support |
| PDF/XLSX/PPTX/ODT/OCR | Not implemented in teacher-facing upload | Planned only |
| AI lesson generation/translation | Not integrated into this planner | Do not claim it exists |
| Authentication/cloud sharing | Not part of this local prototype | Not available |
| Student profiles/grades | Explicitly out of scope for this MVP | Do not collect learner-identifying data |

This table is a product-truth guardrail. Update it only after inspecting implementation and passing the relevant acceptance tests.

## 3. Delivery sequence

### Track A — Make the current local workspace dependable

**Goal:** Ensure the existing browser prototype is safe, understandable and usable before adding new complexity.

Work items:
1. Establish automated browser coverage for create, save, refresh, reopen, edit, print, export and import.
2. Test malformed, oversized, duplicate-ID and unknown-field backup cases; reject invalid input before changing live workspace state.
3. Confirm import is previewed and user-confirmed; preserve existing records on every validation or merge failure.
4. Verify delete confirmation, keyboard navigation, visible focus, form labels, screen-reader names and narrow-screen layout.
5. Document local-only persistence, browser/device boundaries, backup responsibility and the prohibition on sensitive learner data.
6. Add a recovery/export check so a teacher can create and verify a backup before risky local changes.

**Exit criteria:** All automated tests pass; manual keyboard, screen-reader spot-check and mobile/desktop review are recorded; no malformed import can partially mutate the active workspace; limitations remain visible in the UI.

### Track B — Teacher-owned template workflow

**Goal:** Let teachers define their own planning format without silently changing official sections.

Work items:
1. Keep source-file intake separate from parsing and from the live workspace.
2. Detect only formats that have passed format-specific security and compatibility gates.
3. Show source preview beside proposed extracted sections and fields.
4. Let the teacher rename, reorder, add/remove fields, choose field types and mark required/optional.
5. Preserve section order, language, custom labels, tables and repeating rows where the format supports them.
6. Require explicit confirmation before saving a template or creating a plan from it.
7. Associate each plan with an immutable template ID and template version.
8. Keep uploaded source files private and avoid retaining source previews unless the teacher explicitly chooses to save them.

**Format gates:**
- TXT/Markdown/CSV: existing local prototype; strengthen parser and browser regression coverage.
- DOCX: remain disabled in the browser until parser worker integration, representative Word/LibreOffice compatibility corpus, adversarial ZIP/XML testing, independent security review and upload privacy controls pass.
- PDF/XLSX/PPTX/ODT and scanned images: planned, each with its own parser, threat model, fixtures, error handling and acceptance tests. OCR output must be marked uncertain and reviewed by the teacher.

**Exit criteria:** Teacher can correct every detected field before use; malformed/unsupported files fail safely; source data is not executed; original files remain unchanged; saved plans remain tied to the template version used.

### Track C — Complete the lesson-cycle workspace

**Goal:** Move from a form that stores lesson plans to a useful teacher workflow.

Add in small, separately testable increments:
1. Planning: objectives, success criteria, prior knowledge, misconceptions, resources, teacher-selected approach and sequence.
2. Preparation: materials checklist, timing, classroom setup and optional alternative resources.
3. Teaching: printable/phone-readable lesson view with teacher and learner activities clearly distinguished.
4. Differentiation: optional supports and extensions by readiness, language, accessibility and available resources. Avoid fixed ability labels or sensitive learner profiling.
5. Assessment: objective-linked checks for understanding, evidence to observe, success indicators and feedback prompts.
6. Reflection: what worked, what needs adjustment, learner voice/evidence and next lesson actions.
7. Reuse: duplicate a plan, adapt it to another class/grade/language and preserve the original. **Prototype status:** independent duplication and A4 print styling are implemented and browser-tested on PR #38. Mixed Afaan Oromoo and Ethiopic-script content is also covered by save/reload/print regression tests on PR #38 head `73627479702bce44cb7df9042015072d1c6fb2b6`.

**Exit criteria:** Each section can be completed independently; saving/reopening preserves content; the teacher can omit irrelevant sections; print/export is readable; no section is presented as mandatory unless the selected template requires it.

### Track D — Multilingual authoring and localization

**Goal:** Support multilingual teachers without pretending that a language selector performs translation.

Work items:
1. Separate interface locale from lesson content language and source-material language.
2. Store lesson-content language metadata separately from future interface locale; the current local prototype offers English, Afaan Oromoo, Amharic, Tigrigna, multiple/mixed and other/multilingual choices. Mixed-language selection is metadata only; it does not translate content. Stable language tags and per-section language metadata remain planned. The prototype now also stores optional source-material language separately from lesson delivery language, with backward-compatible handling for older saved plans.
3. Externalize interface labels and messages into translation resources.
4. Review Afaan Oromoo, Amharic, English and Tigrigna labels with competent human reviewers.
5. Preserve Unicode, Ethiopic scripts, punctuation, mixed-direction text and font fallbacks in forms, exports and print.
6. For future AI translation, show source and target side by side, flag uncertain terms, preserve curriculum terminology and require teacher review.
7. Keep original source text when translation is requested; never overwrite it silently.

**Exit criteria:** No broken characters in supported browsers/exports; locale and content-language fields remain distinct; translation is never implied unless a translation workflow actually ran and was reviewed.

### Track E — Optional AI teaching assistant

**Goal:** Add assistance only after the deterministic teacher workflow and privacy boundaries are stable.

Possible capabilities:
- Draft lesson options from teacher-supplied curriculum/materials.
- Suggest varied explanations, examples, activities and low-cost resources.
- Offer inclusive adaptations and alternative ways to demonstrate learning.
- Draft formative questions, rubrics and feedback prompts.
- Summarize teacher reflection and propose next steps.
- Transform approved lesson content into scripts, storyboards, narration and media briefs for SEM Studio.

Required safeguards:
- Clearly identify AI-generated suggestions.
- Show inputs, sources and limitations where relevant.
- Never fabricate curriculum citations, standards or research.
- Keep outputs editable and reject/undo easy.
- Do not upload private school/learner information to external services by default.
- No model training on teacher uploads by default.
- Teacher approval before saving generated content as final or publishing media.
- Evaluate outputs across subjects, grade levels and all supported languages before claiming quality.

**Exit criteria:** documented privacy review, provider/data-flow review, evaluation set, failure handling, cost controls and teacher approval UX. This track is not a prerequisite for a useful non-AI MVP.

### Track F — Private cloud and school workspaces (future gated phase)

Do not begin production integration until a separate architecture and authorization review is approved.

Required design:
- Personal workspace ownership and organization-scoped membership.
- Default-deny authorization and server-side checks on every read/write.
- Dedicated schema for lesson plans, templates and version associations; do not overload unrelated content/media tables.
- Row-level security, least-privilege grants, audit events and revocation behavior.
- Explicit choice before migrating unowned legacy browser data to an account.
- Account-switch and sign-out safety; no cross-account transfer of unsynced work.
- Conflict-safe revisions, backups, restore rehearsal and retention policy.
- Organization templates shared only with authorized roles; personal templates private by default.

**Hard gate:** No production schema, RLS, grants, Auth, data, RPC, migration, sync path or deployment changes without explicit owner authorization and a reviewed rollback plan.

## 4. Shared quality gates

Every increment must include:
- A concise problem statement and user story.
- Explicit implemented/planned/blocked status.
- Unit tests for deterministic logic and browser tests for user-visible behavior.
- Malformed input, boundary and failure-path tests.
- Accessibility and responsive review appropriate to the change.
- Privacy and threat-model impact assessment.
- Documentation of known limitations and recovery behavior.
- Exact commit SHA and exact-head CI evidence before describing it as tested.
- Isolated branch and Draft PR for review; no automatic merge.

Never use real student data in test fixtures. Use synthetic data only.

## 5. Priority order for the next engineering cycles

1. Finish and verify the workspace backup-import validation work already under review; ensure the test is tied to the exact branch head.
2. Establish a single teacher-workspace browser regression suite covering the current planner and template builder without coupling their local storage formats.
3. Resolve accessibility and mobile usability defects found by that suite.
4. Add template-version association to the local data model with backward-compatible tests and no data deletion.
5. Build the complete lesson-cycle sections as optional, teacher-controlled fields.
6. Expand multilingual authoring: per-section language metadata, true interface localization, and Unicode export coverage. Current language selection is lesson-level metadata only.
7. Define and prototype the local-only source-material workspace and editable lesson/media briefs, following the separate transformation specification in PR #44. Keep source text, teacher edits and system suggestions distinct; do not call external AI services.
8. Only after the local workflow and privacy gates pass, begin a separately reviewed AI-assistance prototype.
9. Defer cloud/school workspaces until identity, authorization, backup and migration gates are approved.

## 6. Non-goals and protected boundaries

This roadmap does not authorize:
- Merging PR #30 or marking it ready; PR #30 must remain Draft and unmerged.
- Merging any other Draft PR or changing its review state without explicit authorization.
- Production deployment, publication or paid infrastructure.
- Production Supabase schema, RLS, grants, data, Auth, RPC or migration changes.
- Connecting prototype IndexedDB sync to production.
- Enabling DOCX/PDF/XLSX/PPTX/ODT uploads before their individual release gates pass.
- Collecting identifiable student information in the local prototype.
- Automatic public posting or external sharing.

## 7. Change log

- 2026-12-06: Initial execution roadmap created from the inspected master architecture, Teacher Assistant MVP requirements and teacher-assistant prototype documentation. No application behavior or production system changed.
- 2026-12-06: Recorded independent lesson-plan duplication and A4 print layout as implemented in the local prototype and verified by browser CI on PR #38 head `f89ddd3900f4d1cd9fc054ded5a662238ea70c14`. No production system changed.

- 2026-12-06: Clarified that the planner's lesson-language selector records content-language metadata only, added an explicit mixed-language choice and a visible no-automatic-translation note, and added a browser regression for mixed Afaan Oromoo–Amharic content persistence. Exact-head CI is pending on PR #38 head `6f5e2a7ef8a00639c926613dbbf1620319e83ae6`. No translation engine, cloud service or production system was added.

- 2026-12-06: Added optional source-material language metadata independently of lesson delivery language in the Teacher Workspace. Added regression coverage for distinct values and for opening/editing legacy plans that lack the new field. Exact-head CI pending on PR #38 head `8f68c79f2a8f5acfd4aa78af49e77030527481fe`. No translation, cloud sync or production integration was added.

- 2026-12-06: Added a separate Draft specification in PR #44 for a teacher-controlled material-to-lesson workflow. It defines source provenance, independent source/lesson/section language metadata, local-only first implementation, editable lesson structures and media briefs, copyright/privacy safeguards, acceptance criteria, and a gated future AI phase. Roadmap priority updated to implement the local source workspace before optional AI assistance. Specification only; no application behavior or production system changed.

- 2026-12-06: Began Phase A with a separate local-only material workspace prototype in Draft PR #46, stacked on the Teacher Workspace regression branch. The page preserves pasted source text separately from editable lesson-package fields, stores source and intended lesson languages independently, requires permission confirmation, and includes multilingual persistence and safe-rendering browser tests. Pasted text only; no document upload, AI generation, translation, cloud sync, media rendering or publishing. Exact-head browser CI is queued/pending on `63d8f8412e624fe11d2133173821c1acdaaa01ff`; no test pass is claimed yet.
