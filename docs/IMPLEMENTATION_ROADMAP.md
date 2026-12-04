# SEM Studio — Implementation Roadmap

Dates are not promised until the archives and deployment constraints are tested.

## Phase 0 — Reconcile and verify the existing work
- [ ] Reconcile the current repository, both ZIP archives and the earlier Supabase-connected prototype record (see EXISTING_WORK_RECONCILIATION.md).
- [ ] Locate the exact source of the earlier prototype before deciding whether to reuse or replace it.
- [ ] Preserve the existing database and sample content; do not run reset/import/migration operations against real user data.
- [ ] Extract both ZIP archives in a safe local workspace.
- [ ] Read all included documents and inspect the full HTML, CSS and JavaScript.
- [ ] Identify dependencies, external requests, storage behavior and embedded credentials.
- [ ] Run the browser prototype without private data.
- [ ] Record mobile/browser issues and accessibility gaps.
- [ ] Select reusable parts; preserve original archives and record checksums.

**Exit gate:** written inventory, reproducible run instructions, security review and a reuse/replace decision.

## Phase 1 — Product foundation
- [ ] Confirm MVP journey and user roles.
- [ ] Define workspace, user, source-file, lesson, content-version, review and approval data models.
- [ ] Choose a maintainable stack considering free-tier limits, mobile use and operator skills.
- [ ] Implement authentication, workspace isolation and basic navigation.
- [ ] Add automated checks and environment configuration.

**Exit gate:** test users can sign in and cannot access another workspace's private records.

## Phase 2 — Bring-your-own lesson plan
- [ ] Upload and safely store sample documents.
- [ ] Extract text/structure for the first supported formats.
- [ ] Let teachers map their own template fields to SEM fields.
- [ ] Allow corrections before generation.
- [ ] Preserve original file, mapping and version metadata.

**Exit gate:** two different teacher-provided formats complete the upload-to-corrected-structure workflow.

## Phase 3 — Teaching assistant and multilingual drafts
- [ ] Generate one useful output from teacher-approved source material.
- [ ] Link each draft to source passages and learning objectives.
- [ ] Add editing and version history.
- [ ] Pilot English, Afaan Oromoo, Amharic and Tigrigna review with human reviewers.
- [ ] Test age suitability and curriculum alignment.

**Exit gate:** teachers can correct and approve a complete lesson draft.

## Phase 4 — Media production
- [ ] Add narration scripts and storyboards.
- [ ] Integrate replaceable image, audio and video tools.
- [ ] Add captions, transcripts and preview.
- [ ] Measure render time, file size, quality and cost.
- [ ] Keep generated media private until approved.

**Exit gate:** one media item can be generated, previewed, revised and exported.

## Phase 5 — School collaboration and publishing
- [ ] Add reviewer queues and school administration.
- [ ] Add approval history and permissions.
- [ ] Add optional publishing integrations only after authorization and explicit confirmation.
- [ ] Test backup/restore, monitoring and support documentation.

**Exit gate:** a school can review and authorize an item, and recovery procedures have been tested.

## Change control
New ideas are candidate requirements. Assess value, fit, feasibility, risk, dependencies and cost before adding them to committed MVP scope. Version the roadmap and do not silently remove prior decisions.
