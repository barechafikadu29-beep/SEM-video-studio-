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
3. **Teacher Network:** professional identity, cross-school collaboration, staffing, substitute teaching, recruitment, professional portfolios, training and career opportunities. Membership and access are scoped; joining the network does not automatically publish a tutor profile or grant school/learner access.
4. **Tutor Marketplace:** a dedicated, safeguarded service within the Teacher Network where families can discover reviewed tutors, compare teaching experience and approach, request lessons, communicate with guardian visibility, book sessions and access verified reviews. Tutor approval, private document handling, guardian consent, child-safe messaging, availability conflict prevention, payment/payout controls, disputes and jurisdiction-specific legal checks are required. See [Tutor Marketplace architecture](SEM-TUTOR-MARKETPLACE-ARCHITECTURE.md). This is approved for architectural planning, not yet implemented.
5. **Intelligent Scheduling:** coordinate classes, subjects, teachers, rooms, facilities, tutoring, online lessons, exams, meetings and events; handle constraints, conflicts, substitutions, notifications and time zones with human approval.
6. **Virtual Classroom:** future live audio/video, chat, whiteboard, screen sharing, quizzes, assignments, polls, attendance, moderation and classroom controls. Design for low bandwidth, audio-first and asynchronous learning; prioritize child safety.
7. **School Management:** organization workspaces, staff, classes, subjects, learner groups, rooms, calendars, roles, memberships, communication, planning and reports, adopted incrementally.
8. **Media Studio:** multilingual scripts, translations, narration, visuals, animations, presentations, stories and video plans; transform teacher-provided materials into varied learning media with review, approval, versioning and controlled publishing.
9. **Challenge & Rewards:** competitions for students, teachers, schools and teams across academic, innovation, science, technology, creativity, arts, languages, sports and community themes. Define eligibility, registration, submissions, deadlines, judging criteria, qualified judges, verification, results, rewards and appeals. Rewards may include cash, scholarships, certificates, medals, equipment, resources, training, internships, jobs and recognition. Funding may come from sponsors, schools, grants, donations and approved SEM allocations. Safeguards: no pay-to-win, transparent rules/funding, conflict management, privacy/consent, moderation, verified prizes and independent judging.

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

The known project is early-stage and includes a media-studio prototype. This architecture describes intended direction, not confirmed production features. AI generation, translation, voice/video rendering and social publishing integrations require inspection and verification. Teacher Network, Tutor Marketplace, scheduling, virtual classroom, school management, Challenge & Rewards and the shared notification/activity service are not confirmed implemented. Before changes, inspect code and database, preserve existing data, back up, and make small reversible changes. Avoid destructive imports and migrations.

## Shared notification and activity service

SEM should use a shared, privacy-aware Notification and Activity Centre across its product divisions rather than creating disconnected notification systems in each module. Domain events, recipient-specific notifications and workspace activity history are separate concepts. The service should use durable event capture, server-side audience resolution, least-privilege access, idempotent delivery, bounded retries, localization, user preferences and auditable critical notices.

Child-sensitive and safeguarding details must not appear in lock-screen previews, SMS or email subjects. Opening a notification must re-check current access; a notification never grants permission to its underlying resource. Mandatory security and safeguarding workflows must remain distinct from optional product and marketing messages.

**Status:** proposed shared architecture only; no notification service, database schema, queue, provider integration or delivery channel is confirmed implemented. The detailed proposal is under review in [PR #12 — Notification and Activity Centre](https://github.com/barechafadu29-beep/SEM-video-studio-/blob/sem-notification-activity-centre-architecture/docs/SEM-NOTIFICATION-ACTIVITY-CENTRE-ARCHITECTURE.md).

## Teacher-owned lesson-plan formats

The Intelligent Teaching Assistant must support teachers and schools that use their own authorized lesson-plan formats. SEM should extract a proposed structure, show the source beside the extraction, let the teacher correct and confirm it, and then build a dynamic planner from the confirmed version. Existing plans remain pinned to the template version used to create them. Original files remain unchanged; personal templates are private by default and organization templates require role-based access.

This capability is being designed in stages. The current prototype supports only TXT, Markdown and CSV locally in the browser. DOCX, XLSX, PDF, OCR, cloud file storage, sharing and original-layout export are not released.

Implementation references:
- [Template import technical design](SEM-TEMPLATE-IMPORT-TECHNICAL-DESIGN.md)
- [Template parser implementation plan](SEM-TEMPLATE-PARSER-IMPLEMENTATION-PLAN.md)
- [DOCX parser specification](SEM-DOCX-PARSER-SPEC.md)

## Planning note

This is a living planning baseline, not a legal compliance certification, final technical specification or claim that all capabilities are available. Validate country-specific legal, privacy, education, employment, payment and child-protection requirements before launch.
