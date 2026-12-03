# SEM Studio — MVP Requirements

**Status:** proposed baseline for implementation and review, not a claim that features are implemented.

## Users and workspace model
- Long-term audience: teachers, students, schools, families, education organizations and independent education-media creators.
- Initial operational roles: individual teachers, school administrators, instructional leaders, content reviewers, language reviewers and authorized publishers. Student and family-facing portals should be added only with appropriate safeguarding, consent and access controls.
- Separate teacher and school workspaces with explicit roles: owner, administrator, teacher, reviewer and publisher.
- A user's private drafts and uploads are visible only to authorized workspace members.

## Core workflow
A teacher uploads their own source material, checks the extracted structure, selects a format and language, reviews and edits a generated draft, then approves an export or publication. The original upload remains unchanged and linked to every generated version.

## Functional requirements

### FR-01 — Accounts and workspaces
Provide authentication, role-based access and server-side workspace isolation. Record important permission and approval actions.

### FR-02 — Teacher-owned templates and uploads
- Let teachers upload their own lesson-plan templates and source materials.
- Target common formats such as PDF, DOCX, PPTX, XLSX, images and plain text, subject to safe implementation and testing.
- Do not force one fixed lesson-plan structure.
- Let teachers map recognized fields (objectives, prior knowledge, materials, steps, assessment, homework, etc.) to SEM fields, correct extraction errors and save mappings as reusable templates.
- Preserve the original file and record owner, upload time, checksum and version.

### FR-03 — Lesson context
Capture subject, grade/age band, topic, curriculum reference, duration, language and learning objectives. Long-term design should accommodate KG through secondary levels; the MVP should begin with a testable subset. Ask the teacher to resolve uncertain information rather than inventing it.

### FR-04 — Teaching content
For the MVP, support teacher-selected outputs such as explanations, worked examples, stories, activities, visual briefs, narration scripts, quizzes and video scripts. Long-term formats may include pictures, animation/3D explanations, songs/music, drama, interactive learning activities and full video lessons, subject to rights, safety, accessibility and cost review. Keep source references and objectives attached. Mark generated material as draft and allow different teaching approaches.

### FR-05 — Languages
Initial language scope: English, Afaan Oromoo, Amharic and Tigrigna. Keep language configuration extensible so additional languages and locales can be added. Store language metadata per version and support human terminology and language review for all four initial languages. Machine translation is not final approval.

### FR-06 — Review and approval
Support draft, in-review, approved and rejected states. Record reviewer, timestamp, comments and version. Block publishing until required approval. Editing approved content creates a new draft version.

### FR-07 — Export and publishing
Start with export of reviewed content. Publishing integrations are later-phase work and require explicit account authorization and per-item confirmation. Never auto-publish.

### FR-08 — Accessibility and connectivity
Make core screens mobile-usable; provide loading, failure, retry and low-bandwidth feedback. Provide captions/transcripts and text alternatives where relevant.

### FR-09 — Audit and recovery
Record uploads, edits, reviews, approvals, exports and publishing actions. Document and test backup and restore before production.

## Non-functional requirements
- Privacy and data minimization by default.
- Secure authentication and authorization; no secrets in source control or client code.
- Validate file type, signature and size; scan uploads where infrastructure permits.
- Prevent cross-workspace data access.
- Version source materials, templates, prompts and generated outputs.
- Prefer replaceable providers and open formats.
- Document external service dependencies, free-tier limits and operating costs.

## MVP acceptance criteria
A test user can:
1. Sign in and access only an authorized workspace.
2. Upload a lesson plan in a teacher-provided format.
3. Review and correct extracted fields.
4. Generate a selected lesson output linked to its source.
5. Create or review a draft in a supported language; initial release may demonstrate one language end-to-end while documenting remaining language work.
6. Edit, save and retrieve version history.
7. Submit for review and approve/reject with a recorded action.
8. Export an approved item.
9. Verify an unauthorized workspace cannot access the source or output.

## Out of scope for the first MVP
- Autonomous social publishing.
- Unreviewed AI-generated educational content.
- Guaranteed support for every file type or curriculum.
- Building a proprietary video-rendering engine from scratch.
- Automated grading or high-stakes learner decisions.
