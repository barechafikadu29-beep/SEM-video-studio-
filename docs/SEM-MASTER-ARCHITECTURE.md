# SEM Master Platform Architecture

Document version 0.1 | Planning baseline | 2026-12-03

SEM (Smart Education Media), brand line **LEARN • LAUGH • GROW**, is intended as an international, multilingual education ecosystem. Ethiopia is a starting context, not a geographic limit. Initial languages are English, Afaan Oromoo, Amharic and Tigrigna, with extensibility for more languages and curricula.

## Product principles

- Teacher-first: support teachers before, during and after lessons without replacing professional judgment or imposing one teaching method.
- Evidence-informed, inclusive, culturally responsive, accessible and low-bandwidth capable.
- Human oversight for consequential decisions, sensitive actions and public publishing.
- Privacy, child safeguarding, data minimization and least-privilege access by design.
- Modular, interoperable, maintainable and cost-conscious.

## Product divisions

1. **Intelligent Teaching Assistant:** teacher-controlled lesson planning, differentiation, resources, classroom activities, assessment, feedback, reflection and learning-gap support across the complete lesson cycle. Teachers retain control over pedagogy, language, subject and context.
2. **School Experience Hub:** lessons, peer observation, professional learning, projects, clubs, meetings, events, announcements, records, communication and teacher/student voice. Improvement loop: voice → evidence → action → review.
3. **Teacher Network:** future cross-school staffing, substitute teaching, remote teaching, tutoring and collaboration. Matching may consider subject, grade, curriculum, qualifications, language, experience, location, time zone, availability and mode. Verification, school approval, clear terms, compensation, attendance, feedback, dispute handling and country-specific legal/safeguarding checks are required.
4. **Intelligent Scheduling:** coordinate classes, subjects, teachers, rooms, facilities, tutoring, online lessons, exams, meetings and events; handle constraints, conflicts, substitutions, notifications and time zones with human approval.
5. **Virtual Classroom:** future live audio/video, chat, whiteboard, screen sharing, quizzes, assignments, polls, attendance, moderation and classroom controls. Design for low bandwidth, audio-first and asynchronous learning; prioritize child safety.
6. **School Management:** organization workspaces, staff, classes, subjects, learner groups, rooms, calendars, roles, memberships, communication, planning and reports, adopted incrementally.
7. **Media Studio:** multilingual scripts, translations, narration, visuals, animations, presentations, stories and video plans; transform teacher-provided materials into varied learning media with review, approval, versioning and controlled publishing.
8. **Challenge & Rewards:** competitions for students, teachers, schools and teams across academic, innovation, science, technology, creativity, arts, languages, sports and community themes. Define eligibility, registration, submissions, deadlines, judging criteria, qualified judges, verification, results, rewards and appeals. Rewards may include cash, scholarships, certificates, medals, equipment, resources, training, internships, jobs and recognition. Funding may come from sponsors, schools, grants, donations and approved SEM allocations. Safeguards: no pay-to-win, transparent rules/funding, conflict management, privacy/consent, moderation, verified prizes and independent judging.

## Identity and workspaces

One person identity with a personal workspace and memberships in multiple schools, organizations and projects. Organizations approve local memberships and roles; platform administrators manage global rules. Potential roles: Platform Administrator, Organization Owner, School Administrator, Director, Department Head, Teacher, Student, Parent, Competition Organizer, Judge, Sponsor/Partner and Support. Enforce least privilege, workspace-scoped permissions, separation of personal and institutional records and audit logs.

## Business model

A free foundation with optional individual Pro and institutional subscriptions. Potential additional revenue: disclosed network fees, tutoring, professional development, training, specialist services, resources, media services, sponsorships and grants. Do not undermine access to essential teaching and safeguarding functions.

## Technical governance

Confirm the stack only after inspecting the existing repository, prototype, database and deployment. Use modular interfaces and versioned APIs, tenant isolation, server-side authorization, secure authentication, scoped roles, audit logs, backups and tested recovery. Review migrations; never make destructive changes without backup and explicit approval. Apply data minimization, retention, consent, child safeguarding and jurisdiction-aware review. Support localization, accessibility and low bandwidth. Validate AI outputs, retain context/source awareness, moderate and require human review for consequential outputs. Use tests, monitoring, incident response, staged releases and rollback. Never expose passwords, tokens, private credentials, service-role keys or sensitive learner data.

## Phased roadmap

1. Foundation: inspect and preserve repository/prototype; document requirements, risks, roles, data flows, environments, backups and release process.
2. Teacher-first MVP: pilot lesson-cycle support and teacher-controlled content creation/review.
3. School foundation: organization workspaces, memberships, roles and selected school workflows.
4. Teacher Network pilot: narrow safeguarded use case in a defined jurisdiction.
5. Challenge & Rewards pilot: transparent competition with verified judging and prizes.
6. Virtual Classroom and integrations after safety, connectivity, operations and cost validation.
7. International expansion country by country, localizing curricula, languages, policies, payments and support.

## Continuous improvement

Capture new ideas with origin, intended users and problem. Assess value, feasibility, cost, dependencies, risks and mission fit. Track Proposed, Approved, Deferred, Under Test, Rejected or Released. Update architecture and roadmap for approved ideas; preserve version history. Software, AI models, curricula, translations, security rules and content must be versioned, tested, reversible and transparent. Consequential changes require authorized human approval. Clearly distinguish proposed, planned, in-development, testing and released capabilities.

## Current implementation status

The known project is early-stage and includes a media-studio prototype. This architecture describes intended direction, not confirmed production features. AI generation, translation, voice/video rendering and social publishing integrations require inspection and verification. Teacher Network, scheduling, virtual classroom, school management and Challenge & Rewards are not confirmed implemented. Before changes, inspect code and database, preserve existing data, back up, and make small reversible changes. Avoid destructive imports and migrations.

## Teacher-owned lesson-plan formats

The Intelligent Teaching Assistant must support teachers and schools that use their own authorized lesson-plan formats. SEM should extract a proposed structure, show the source beside the extraction, let the teacher correct and confirm it, and then build a dynamic planner from the confirmed version. Existing plans remain pinned to the template version used to create them. Original files remain unchanged; personal templates are private by default and organization templates require role-based access.

This capability is being designed in stages. The current prototype supports only TXT, Markdown and CSV locally in the browser. DOCX, XLSX, PDF, OCR, cloud file storage, sharing and original-layout export are not released.

Implementation references:
- [Template import technical design](SEM-TEMPLATE-IMPORT-TECHNICAL-DESIGN.md)
- [Template parser implementation plan](SEM-TEMPLATE-PARSER-IMPLEMENTATION-PLAN.md)
- [DOCX parser specification](SEM-DOCX-PARSER-SPEC.md)

## Planning note

This is a living planning baseline, not a legal compliance certification, final technical specification or claim that all capabilities are available. Validate country-specific legal, privacy, education, employment, payment and child-protection requirements before launch.


## Verified engineering status — 2026-12-11

This dated status supplements the planning baseline above. It records development evidence only; open draft branches are not released capabilities.

### Workstream register

| Workstream | Verified state | Next safe gate |
|---|---|---|
| Core architecture and sync | PR #30 remains an isolated IndexedDB outbox/session-fencing prototype. Its documented disposable PostgreSQL and browser checks do not prove real Supabase JWT/PostgREST integration or migration safety. | Keep the outbox disconnected. Complete real disposable Supabase integration, schema/payload reconciliation, migration/backfill rehearsal and single-writer cutover design before any production proposal. |
| Teacher workspace | Teacher Assistant lesson planning, objective alignment, differentiation, local backup and teacher-owned template experiments exist in development branches. They are not a cloud-synced production workspace. | Continue exact-head browser tests for persistence, import atomicity, storage failures, keyboard use and accessible recovery. |
| AI media production | Media Studio remains a prototype/architecture workstream; no verified end-to-end AI generation or publishing integration is established by this review. | Specify a reproducible free/open-source-first pipeline, rights/safeguarding review and human approval gates before connecting services. |
| Multilingual/localization | PR #122 provides a CommonJS locale resolver foundation; PR #127 adds isolated preference storage; PR #128 inventories static strings; PR #129 adds dynamic-message inventory. All remain Draft/open/unmerged. PR #128 has two successful exact-head pull-request workflows; PR #127 has one successful pull-request workflow. PR #129 has no exact-head CI run observed. | Resolve the browser module boundary, complete reviewer-approved dictionaries, then test preference persistence and full static/dynamic browser switching without touching lesson-language data. |
| School administration and assessment | Product architecture is specified, but no verified production school-management, finance, parent-portal or assessment service is established by this review. | Build synthetic-data-only workflow prototypes with role matrix, audit events, data minimization and teacher/school approval. |
| Security, privacy and child protection | The master design sets least privilege, data minimization, safeguarding and human oversight. PR #30's sync/security prototype remains isolated and its release gates remain open. | Keep production credentials/data untouched; threat-model school roles, student/parent access, retention, consent and incident recovery before service integration. |
| DevOps and testing | Draft PRs and branch-specific CI are active. PR #122 currently has a failing syntax/test workflow: 10 of 12 template-parser tests pass; two fail because the builder test cannot find `parseTemplateJson` and then evaluates malformed extracted source. This failure is in the template-builder test surface, not evidence that the locale resolver itself failed. | Reconcile the template-builder source/test contract and obtain green exact-head CI before treating the stacked locale foundation as an integration candidate. |
| Localization content governance | The inventory includes safety notices, dynamic validation, confirmation and recovery messages. Sample Unicode fixtures are not reviewed translations. | Qualified reviewers must approve complete Afaan Oromoo, Amharic and Tigrigna dictionaries. Do not claim those interface locales are supported until complete. |

### Verified dependency and safety notes

- PR #129 is based on PR #128's exact head `35ccda7cbd76a972b8ac7a05dd47c1273140c5c0`; its head is `802b5c69cd49f835ed0a83fe88730244acbba06b`. The PR is Draft/open/unmerged. Its metadata exposed a non-null merge-commit field despite `merged=false`; treat the PR state as unmerged and do not infer integration from that field.
- PR #122 is based on `sem-development` at `e4310b2db41618cd30b26133f5f298f1d573da5c`; its exact-head workflow run `48515655316` failed in the template-parser test step. The failure must be diagnosed in its own scope, not hidden by weakening assertions.
- PR #127's head `bafabf1f9d5fcfca1778837ccc12ccc5a30a60e1` has a successful pull-request workflow `48517265778`. This Node-level result does not prove browser compatibility.
- PR #128's head `35ccda7cbd76a972b8ac7a05dd47c1273140c5c0` has successful pull-request runs `48541069252` and `48541069258`.
- PR #30 is explicitly protected: keep it Draft/open/unmerged and never connect its outbox to production sync without separately authorized release gates. No Supabase production schema, RLS, grants, Auth, RPC, data or migration changes are authorized by this roadmap note.
- No deployment, publishing, paid infrastructure, production data operation or sign-in/migration-flow change is included in this status update.

Status labels in this register mean: **verified** = inspected in repository/CI metadata; **prototype** = development artifact only; **tested** = named exact-head CI evidence; **planned** = not implemented; **blocked** = a specific unresolved gate prevents claiming readiness.
