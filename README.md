# Smart Education Media (SEM)

**LEARN • LAUGH • GROW**

Smart Education Media (SEM) is a teacher-first, multilingual education and media platform in development. Its long-term purpose is to help teachers and education communities plan, create, adapt, review and share high-quality learning experiences while preserving each teacher's professional judgment, language, culture, curriculum and teaching style.

SEM is designed for an international audience. Initial language priorities include **English, Afaan Oromoo, Amharic and Tigrigna**; the architecture should remain extensible to additional languages.

> **Project status:** Early-stage prototypes and architecture proposals. This repository is not a production-ready education platform. Proposed capabilities must not be described as shipped features.

## Product principles

- **Teacher-first:** Support teachers before, during and after lessons, both inside and outside the classroom.
- **Teacher agency:** Offer flexible methods and options; do not impose one teaching style or replace teacher judgment.
- **Evidence-informed:** Encourage accurate, age-appropriate, inclusive and scientifically grounded learning.
- **Multilingual by design:** Respect language, culture and curriculum; require human review for important translations.
- **Human approval:** Generated or imported material remains a draft until an authorized person reviews and approves it. Approval is separate from publication.
- **Privacy and safeguarding:** Minimize personal data, protect children and keep private portraits, recordings, learner records and school documents out of public source control.
- **Accessible and practical:** Design for mobile devices, low-bandwidth environments, assistive technology and different levels of digital access.
- **Traceable and maintainable:** Preserve source references, versions, edits, approvals, permissions and release history.

## Long-term product areas

SEM's planned ecosystem includes:

1. Intelligent Teaching Assistant
2. School Experience Hub
3. Teacher Network
4. Tutor Marketplace
5. Intelligent Scheduling
6. Virtual Classroom
7. School Management
8. Media Studio
9. Challenge & Rewards

These are architectural product areas, not a statement that every module is implemented. Each area must be delivered in phases with clear privacy, security, safeguarding, accessibility and quality gates.

## What exists today

The repository contains several distinct prototypes and engineering experiments. They should not be confused with one integrated production platform.

| Area | Current status |
|---|---|
| SEM Studio Online | Early cloud-connected media workspace with Supabase email/password authentication, script records, content-plan records, media metadata, browser-local persistence and cloud synchronization |
| Teacher Assistant planner | Browser-local lesson-planning prototype; not connected to the SEM cloud workspace |
| Teacher template builder | Separate browser prototype for teacher-owned source/template structures; see the template-import architecture for supported formats and limitations |
| DOCX parsing | Isolated backend/parser experiments and tests; DOCX upload is not enabled in the browser template builder |
| AI content generation, translation and voice/video production | Not connected as an end-to-end production workflow |
| Actual media-file storage and direct social publishing | Not implemented in the current media workspace |
| Tutor Marketplace, school management, virtual classroom, scheduling and notifications | Architecture proposals/planned capabilities; not production features |

For a verified snapshot of the current prototypes and their limitations, start with [the SEM prototype review](docs/SEM-PROTOTYPE-REVIEW.md). For the overall product direction, see [the master architecture](docs/SEM-MASTER-ARCHITECTURE.md).

## Repository guide

### Product and engineering documents

- [Master architecture](docs/SEM-MASTER-ARCHITECTURE.md) — product divisions, principles and high-level system direction.
- [Teacher Assistant MVP requirements](docs/SEM-TEACHER-ASSISTANT-MVP-REQUIREMENTS.md) — teacher-first lesson-planning requirements.
- [Prototype review](docs/SEM-PROTOTYPE-REVIEW.md) — observed prototype capabilities, database review and known limitations.
- [Template import architecture](docs/SEM-TEMPLATE-IMPORT-ARCHITECTURE.md) — source-format scope, parsing boundaries and review model.
- [MVP test plan](docs/SEM-MVP-TEST-PLAN.md) — verification approach and release gates.
- [DOCX parser specification](docs/SEM-DOCX-PARSER-SPEC.md) — experimental backend parser scope and constraints.
- [Teacher Assistant prototype README](teacher-assistant-mvp/README.md) — local planner and template-builder context.
- [SEM Studio Online README](test-online/SEM-Studio-Online/README.txt) — cloud-connected prototype notes.
- [Brand assets guidance](brand-assets/README.md) — approved brand assets and privacy restrictions.

### Main working directories

- `teacher-assistant-mvp/` — local teacher planner, template builder and parser experiments.
- `test-online/SEM-Studio-Online/` — early cloud-connected media workspace prototype.
- `docs/` — requirements, architecture, reviews, test plans and engineering decisions.
- `brand-assets/` — approved public brand assets only.

## Development and release discipline

- Use `sem-development` for the current development baseline and separate feature branches for changes.
- Open pull requests with a clear scope, verification evidence, known limitations and rollback considerations.
- Keep experimental work separate from production-ready functionality.
- Verify the current branch and file history before replacing or deleting anything.
- Preserve existing user records; use backups and tested, reversible migrations before database changes.
- Never commit passwords, service-role keys, access tokens, private portraits, children's images, voice recordings, learner information or confidential school records.
- Do not merge, deploy, activate payments or publish externally until the relevant tests and authorized human review are complete.

## Getting started

1. Read the [master architecture](docs/SEM-MASTER-ARCHITECTURE.md).
2. Read the [prototype review](docs/SEM-PROTOTYPE-REVIEW.md) before assuming a feature exists.
3. Choose the relevant prototype directory and follow its README.
4. Make changes on a feature branch and add focused tests.
5. Open a draft pull request until the implementation, security and release checks are complete.

SEM should grow as a dependable education partner for teachers, learners, families and schools—not as a collection of disconnected tools. Every new capability should strengthen learning, teacher agency, trust, safety and accessibility.
