# SEM Studio — Reference Architecture

**Status:** proposed architecture for review. This is not a description of currently implemented infrastructure. Reconcile the existing local planner, uploaded archives and any earlier Supabase prototype before adopting these decisions.

## 1. Product architecture principles

1. **Teacher-led, not method-prescriptive.** The system assists with preparation, differentiation, assessment, reflection and media creation while leaving professional decisions with the teacher.
2. **Source-first.** Preserve the original teacher material. Every extracted or generated artifact must remain traceable to its source and version.
3. **Human-controlled.** AI output is a draft. Review and approval are explicit states, not a decorative status label.
4. **Private by default.** Separate school and personal workspaces; never place private uploads in public Git or public object storage.
5. **Language-aware.** Treat English, Afaan Oromoo, Amharic and Tigrigna as initial supported languages, while allowing future locales. Keep the source language and output language explicit.
6. **Provider-independent.** Keep AI, translation, speech, image, video and publishing integrations behind replaceable adapters.
7. **Incremental and affordable.** Prefer free/open-source components and a small deployable system. Add complexity only when actual usage requires it.

## 2. Recommended deployment shape

Start with a **modular monolith**, not microservices:
- A responsive web application / installable PWA for teachers and school teams.
- One trusted backend/API boundary for authorization, file metadata, workflow transitions and provider calls.
- A relational database for users, workspaces, lesson plans, versions, reviews and audit events.
- Private object storage for source documents and generated media.
- Background jobs for document extraction and media generation when needed.
- An adapter layer for AI and external media/publishing providers.

This keeps deployment and support manageable while preserving module boundaries for later scaling.

### Existing Supabase decision gate

Supabase is a candidate because earlier work reportedly connected a prototype to Supabase. Keep and reuse that project only after verifying:
- project ownership and environment;
- authentication mode and account recovery;
- database tables and migration history;
- RLS on every user-owned table;
- storage bucket privacy and object-level authorization;
- backup/restore and free-tier limits;
- whether the current browser app ever exposes a privileged key.

A browser client may use a publishable/anon key only when every protected operation is constrained by correctly tested server-side RLS. A service-role or other privileged secret must never be shipped to the browser. AI provider secrets and privileged operations belong on trusted server-side functions.

If the existing Supabase project cannot meet the verified requirements, compare alternatives before migrating. Do not create a second production database merely to bypass an unresolved configuration issue.

## 3. Logical modules

- **Identity and workspaces:** user profile, school/organization, workspace membership and roles.
- **Source library:** original uploads, checksums, file metadata, access policy and retention.
- **Template mapper:** teacher-defined lesson-plan formats, extracted field candidates, mapping rules and teacher corrections.
- **Lesson workspace:** curriculum context, objectives, lesson versions, activities, differentiation and reflection.
- **Generation orchestrator:** provider-neutral jobs for text, translation, narration, visuals and media.
- **Review and approval:** reviewer queues, comments, version-specific decisions and approval history.
- **Media library:** private generated assets, captions, transcripts, thumbnails and exports.
- **Publishing adapters:** optional channel connections and publish jobs, disabled until explicit authorization.
- **Audit and operations:** access events, job state, errors, backups, retention and administrative controls.

## 4. Teacher-material processing pipeline

1. **Upload:** validate extension, MIME type, signature and size; store the original privately.
2. **Extract:** parse supported formats in an isolated processing step; record extraction tool/version and warnings.
3. **Map:** suggest fields against the teacher's own template. Do not assume all teachers use the same lesson-plan structure.
4. **Teacher correction:** show the extracted fields and source preview; teacher confirms or edits before generation.
5. **Plan:** connect objectives, learner context, curriculum and selected teaching approach.
6. **Generate:** create a versioned draft using the chosen output format and language.
7. **Review:** check source alignment, educational accuracy, language, age suitability, accessibility and rights.
8. **Approve:** record an authorized decision against the exact content version.
9. **Export/publish:** export approved material; public publishing requires a separate explicit action and audit event.

If source extraction is uncertain, stop and ask for correction rather than silently filling gaps.

## 5. Core data entities

Suggested logical entities (final schema follows inspection of existing tables):

- `profiles` — user profile linked to authentication identity.
- `organizations` — schools or education organizations.
- `workspaces` — personal or organization workspaces.
- `workspace_memberships` — user, workspace, role and status.
- `source_assets` — original files, checksum, owner, storage key and classification.
- `lesson_templates` — teacher-owned template definitions and versions.
- `template_mappings` — mapping from a teacher's fields to SEM concepts.
- `lessons` — stable lesson identity and curriculum context.
- `lesson_versions` — immutable snapshots of lesson content, language and source links.
- `generation_jobs` — task status, provider, model, input/output references and retry metadata.
- `media_assets` — generated files, format, captions, rights and storage metadata.
- `review_requests` / `review_decisions` — reviewer comments and decisions tied to a specific version.
- `approval_events` — immutable record of authorization.
- `publishing_connections` / `publishing_jobs` — later-phase integrations and explicit publish requests.
- `audit_events` — important access and change history.

Do not create this schema on the existing project until the current schema, policies and data have been exported and reviewed.

## 6. Version and approval integrity

- Keep uploaded source files immutable; corrections create new versions or annotations.
- Every generated draft records source asset IDs, source version/checksum, language, template/prompt version and provider/model metadata where available.
- An approval is attached to one exact content version (or content hash), not merely to a lesson record.
- Editing an approved version creates a new draft and requires review again.
- Publishing is impossible unless the requested version has valid approval and the publisher has permission.
- Record who requested, approved, exported or published the item and when.

## 7. Security boundaries

- Enforce workspace authorization on the server for every read, write, file download and job action.
- Apply least-privilege roles and deny access by default.
- Keep private storage private; use short-lived authorized access links.
- Never trust client-provided workspace IDs, roles, file paths or approval states.
- Validate and isolate uploaded files; never execute uploaded content.
- Keep secrets out of Git, browser bundles, logs and generated outputs.
- Do not send private source material to an external provider without clear disclosure and user authorization.
- Use synthetic data for development and test cross-workspace access with separate accounts.
- Define retention, deletion, export and incident-response procedures before production.

## 8. Delivery sequence

1. Reconcile existing code, archives, Supabase configuration and current data.
2. Fix confirmed prototype security defects and write browser regression tests.
3. Decide the canonical prototype and target data store.
4. Stabilize the local lesson-planning workflow and backup/restore.
5. Add teacher-owned template upload and field mapping.
6. Add secure accounts/workspaces and server-side authorization.
7. Add one end-to-end, source-grounded lesson-draft workflow.
8. Add human review and version-bound approval.
9. Add the four initial language workflows with competent human review.
10. Add narration, visual and video production.
11. Add school collaboration and optional, explicitly approved publishing.

## 9. Architecture decision gates

Do not advance a phase until its exit criteria have evidence. In particular, do not start AI/media integration before source upload, teacher correction, versioning, permissions and approval semantics are stable. Do not migrate databases before a verified backup and restore test.
