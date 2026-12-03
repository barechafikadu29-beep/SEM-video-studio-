# SEM Teacher Assistant MVP — Product Requirements

**Version:** 0.1  
**Status:** Prototype scope for development  
**Branch:** `sem-development`

## Purpose
Give teachers a flexible workspace to prepare, organize, review and reflect on lessons. The assistant supports professional judgment; it does not prescribe one pedagogy, replace teachers or claim to generate AI content before an AI service is integrated.

## Core lesson-plan fields
- Plan title, working language, country/curriculum, grade or learner level, subject, topic and duration.
- Learner context without personally identifying learner data.
- Learning objectives and success criteria.
- Prior knowledge and likely misconceptions.
- Resources and preparation.
- Teacher-selected teaching approach or style.
- Lesson sequence and teacher/learner activities.
- Differentiation, inclusion and learner support.
- Formative assessment and feedback.
- Post-lesson reflection.

## MVP interactions
1. Create, edit and save a lesson plan.
2. View saved plans and reopen a plan.
3. Set status: Draft, Ready for review, Reviewed.
4. Delete only after confirmation.
5. Export plans as JSON and merge a JSON backup.
6. Print the current plan using browser print.

## Language
The initial language selector includes English, Afaan Oromoo, Amharic, Tigrigna and Other/multilingual. This first prototype stores the selected language as metadata; it does not automatically translate labels or content. Full interface localization is a later task.

## Data and privacy boundary
This prototype stores plans in browser local storage only. It has no authentication, cloud sync, database persistence, multi-device access or organization sharing. Do not use it with identifiable student information or confidential school records. A later authenticated/cloud version needs tenant-aware authorization, RLS, backup/recovery and a reviewed retention policy before real school use.

## Explicit non-goals
- AI-generated lesson plans, translation or claims of evidence validation.
- Student profiles, grades or identifiable learner records.
- School-wide sharing, collaboration or role-based approvals.
- Database migrations or changes to existing SEM tables.
- Automatic publishing or external integrations.

## Acceptance checks
- Create a plan with required title and objectives.
- Saved plan remains after refresh in the same browser.
- Reopen and edit a saved plan.
- Deletion requires confirmation.
- Export creates valid JSON; import rejects malformed input and merges by ID.
- Print view focuses on the lesson plan.
- Responsive on narrow and desktop viewports.
- UI clearly discloses local-only storage and warns against sensitive learner data.

## Next phase gates
1. Run browser tests on desktop and mobile.
2. Review local storage/import code and accessibility.
3. Design a dedicated lesson-plan schema rather than overloading `sem_content_plans`.
4. Prepare a reviewed SQL migration with per-user ownership and RLS; do not apply until explicitly approved.
5. Add cloud sync, version history and organization roles only after tests.
6. Add optional AI assistance with teacher-controlled prompts, transparent limitations, editability and human review.

## Bring Your Own Lesson-Plan Format (core SEM requirement)

**Status:** Approved product requirement; not yet implemented.

A teacher or school must be able to upload its own lesson-plan template. SEM must adapt its planning workspace to the uploaded format rather than force everyone into one fixed SEM template. Preserve the user's section names, order, language, school identity, tables, required fields and preferred teaching approach.

### Target input formats
DOCX, PDF (including scanned PDFs through OCR), XLSX/XLS, ODT, PPTX where appropriate, PNG/JPG/JPEG scans or photographs, and simple TXT/Markdown/CSV templates. Actual format support must be validated and released format by format. Unsupported, encrypted, corrupted or password-protected files must receive a clear explanation.

### Required workflow
1. Upload a template and confirm permission to use it.
2. Detect file type, language, pages/sheets, headings, tables, labels and checkboxes; use OCR for image-only templates where available.
3. Propose a map of sections, field labels/types, required/optional status, order, instructions and repeating table rows.
4. Show an editable preview. Let the user correct, rename, reorder, add or remove fields. Ask rather than guess when interpretation is uncertain.
5. Generate a dynamic planning form that follows the confirmed template. Add optional SEM teaching-support fields only with the user's consent; never silently change official required sections.
6. Let the teacher complete, save, revise, review and reflect while retaining control of pedagogy and content.
7. Export into the original format where feasible. If only an equivalent DOCX/PDF is available, disclose layout differences before export.
8. Allow saving to a private personal template library or explicitly sharing with an authorized school workspace.

### Two working modes
- **Preserve original layout:** retain logos, headers, footers, tables, page size, orientation, section sequence, typography and page breaks as closely as technically possible.
- **Adaptable digital form:** retain the template's field names and structure while optimizing completion on phones, tablets and computers. Switching modes must not lose entered information.

### Template governance and privacy
Personal templates belong to the uploader. School templates belong to the organization and are accessible only to authorized members. Support versions and change history; existing lesson plans must remain associated with the template version used to create them. Files are private by default. Validate file type and size, scan uploads, isolate parsers, and never execute macros, embedded scripts or active content. Do not train models on uploaded templates or lesson content by default. Enforce per-user and per-organization access controls and audit logs. Require confirmation that the uploader has permission to use the template.

### Acceptance criteria
- Upload a supported file and identify its type.
- Preview and edit detected sections and fields before creating the form.
- Correct misread fields, reorder sections and mark required fields.
- Retain original labels, order, language, custom fields and repeating tables.
- Save and reopen plans with their template association.
- Clearly label original-layout exports versus equivalent-format exports.
- Keep templates private unless explicitly shared.
- Report parsing errors, OCR uncertainty and unsupported formatting.

### Delivery phases
A. Template upload, structure extraction, editable field-map preview and template metadata.  
B. Dynamic form rendering and draft saving.  
C. Original-format export for supported formats plus a clearly disclosed print/PDF fallback.  
D. Organization libraries, roles, defaults, versioning and audit trail.  
E. Expanded format coverage, OCR/language quality, accessibility and security testing.

The current local-only planner does **not** yet implement template upload, parsing, dynamic form generation or original-format export. Do not describe this requirement as released until its acceptance tests pass.


## Technical design reference

The implementation architecture, normalized template model, parser strategy, storage/security requirements, export modes and release acceptance tests are maintained in [SEM Template Import Technical Design](SEM-TEMPLATE-IMPORT-TECHNICAL-DESIGN.md). The design is approved, but template upload and parsing remain unimplemented until the relevant phase passes its tests.
