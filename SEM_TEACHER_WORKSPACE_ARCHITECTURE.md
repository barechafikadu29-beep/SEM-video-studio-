# SEM Teacher Workspace Architecture

**Status:** Architecture proposal; not implemented application functionality  
**Version:** 1.0  
**Branch:** `sem-teacher-workspace-architecture`  
**Baseline:** `main` at `03e5093484bc114c405666cb1e3ccd680f1e1fa8`  
**Scope:** Teacher-facing workspace and its safe integration boundaries with school, learning, assessment and media services.

## 1. Product intent and design principles

The SEM Teacher Workspace is a professional working environment that helps teachers prepare, teach, assess, reflect, communicate and grow. It is an assistant, not an automated supervisor and not a replacement for teacher expertise.

1. **Teacher agency:** teachers choose their methods, adapt suggestions and approve materials and consequential actions.
2. **Context before generation:** subject, grade, curriculum, language, learner needs, lesson duration and available resources are explicit inputs; the assistant must expose assumptions.
3. **Evidence-aware assistance:** distinguish curriculum requirements, verified source facts, pedagogical suggestions and generated examples. Show sources where available and flag uncertainty.
4. **Multilingual by design:** English, Afaan Oromoo, Amharic and Tigrigna are first-class interface and content languages. Preserve the source language and allow side-by-side review. Human validation is required for high-impact translations and local curriculum terminology.
5. **Privacy by default:** collect the minimum learner information needed. Do not expose identifiable student information to public media workflows.
6. **Accessible and inclusive:** support low-bandwidth use, keyboard navigation, readable layouts, multiple formats and differentiated learning needs.
7. **Interoperable and reversible:** keep modules loosely coupled, version data contracts and provide export/backup paths.
8. **Human approval gates:** generated lesson content may be drafted automatically, but sharing, publishing, grading decisions and sensitive learner interventions require an authorized human.

## 2. Workspace information architecture

The teacher's landing page is a task-oriented dashboard, not a social feed.

- **Today:** timetable, upcoming lessons, pending reviews, reminders and recent drafts.
- **My classes:** authorized classes, grade/section, subject assignments and learner roster with minimum necessary data.
- **Lesson studio:** lesson plans, objectives, teaching sequence, differentiation, resources and reflection.
- **AI teaching assistant:** contextual help for planning, explanations, examples, activities, questions, feedback language and adaptation.
- **Learning materials:** teacher-owned uploads, approved school resources, generated derivatives and source/copyright metadata.
- **Assessment:** formative checks, rubrics, question banks, feedback drafts and class-level learning patterns.
- **Learner support:** accommodation notes and teacher observations with strict access and retention controls.
- **Professional learning:** teacher-selected goals, reflection journal, peer learning and optional training resources.
- **Communication:** school-approved messages to families, learners or colleagues, subject to role and school policy.
- **Settings:** language, accessibility, notification preferences, connected school, privacy and export controls.

Navigation must adapt to permissions. A teacher should not see another teacher's classes or private records merely because they share a school.

## 3. Core user journeys

### A. Prepare a lesson

1. Teacher selects an assigned class, subject, topic and intended language.
2. SEM offers curriculum/competency references available for that jurisdiction and clearly labels gaps or uncertain mappings.
3. Teacher sets objectives, duration, prior knowledge, resources and learner context.
4. Assistant proposes a flexible lesson structure, activities, examples, checks for understanding and differentiated options.
5. Teacher edits, accepts or rejects each suggestion; the system records provenance and version history.
6. Teacher saves a draft, exports it, or shares it with an authorized colleague.

**Acceptance:** a teacher can complete and save a lesson without accepting any AI suggestion; all generated elements remain editable and attributable.

### B. Transform a source into teaching materials

1. Teacher uploads or selects a source they are authorized to use.
2. SEM records source title, owner/uploader, language, rights/permission status and version.
3. Teacher chooses output type (summary, slides, worksheet, narration, visual explanation, story, video script or other supported format), audience and language.
4. SEM generates a draft with source references and flags unsupported additions.
5. Teacher reviews factual accuracy, language, accessibility, age suitability and rights.
6. Only an explicitly approved version can be shared or sent to a publishing workflow.

**Acceptance:** no source is public by default; drafts cannot be published by an unattended generation job; derivatives retain source attribution.

### C. Assess and respond

1. Teacher creates or selects a formative check, rubric or question set.
2. Teacher reviews answer key, difficulty, curriculum alignment and language.
3. Teacher records/imports only authorized results.
4. SEM summarizes class-level patterns and suggests possible reteaching or enrichment options.
5. Teacher validates interpretations and decides what action to take.

**Acceptance:** AI-generated scores or interpretations are never treated as authoritative without teacher review; no automated high-stakes grading, discipline or placement decisions.

### D. Reflect and improve

After a lesson, teacher may record what worked, learner questions, time use and next steps. SEM can suggest reflective prompts and optional professional-learning resources. Reflection remains private to the teacher unless explicitly shared.

## 4. Module boundaries and ownership

| Module | Primary responsibility | Key records | Initial access |
|---|---|---|---|
| Teacher home | Task overview and navigation | dashboard preferences, reminders | authenticated teacher |
| Class context | Authorized teaching assignments | school, class, subject, roster reference | assigned teacher; school roles as permitted |
| Lesson studio | Plan creation and versioning | lesson plan, objective, activity, resource link | owner; explicitly shared collaborators |
| Teaching assistant | Contextual generation and explanations | prompt context, draft, provenance, feedback | teacher; service access constrained |
| Resource library | Source and derivative management | resource, file metadata, rights, version | owner and authorized school users |
| Assessment | Formative assessment and feedback | assessment, item, rubric, response, review | assigned teacher and authorized roles |
| Learner support | Minimal support context | accommodation/observation record | narrowly authorized staff |
| Communication | Approved communication | message draft, recipient scope, delivery state | authorized sender |
| Professional learning | Reflection and development | journal, goal, learning activity | teacher by default |
| Approval and audit | Human review and accountability | approval, event, actor, timestamp | authorized reviewers/auditors |

These are logical boundaries. They do not require one microservice per module. The first implementation should favor a small, maintainable application with clear service interfaces and database ownership rules.

## 5. Conceptual data model

The following entities are proposed. They are not a statement about the current production database schema.

- **User**: identity reference, display preferences, locale.
- **School**: tenant boundary and school-level policy.
- **Membership**: user, school, role, status and effective dates.
- **TeachingAssignment**: teacher, class, subject, academic period and authorization scope.
- **ClassGroup**: school, grade, section and academic year.
- **LearnerReference**: minimal internal identifier and class membership; detailed PII remains in the authoritative school system where possible.
- **LessonPlan**: owner, assignment, title, language, objectives, duration, status, version and timestamps.
- **LessonComponent**: ordered activities, teacher notes, materials, differentiation and assessment checks.
- **Resource**: source/derivative classification, storage reference, language, rights, provenance, visibility and version.
- **GenerationJob**: requested output, model/provider metadata, input references, status and safety result. Avoid retaining raw prompts containing student PII.
- **Assessment**: author, class/subject scope, items, rubric, answer key version and review status.
- **AssessmentResult**: learner reference, assessment version, teacher-verified result and feedback visibility.
- **SupportNote**: restricted category, author, purpose, retention date and access log.
- **Approval**: object/version, reviewer, decision, reason and timestamp.
- **AuditEvent**: actor, tenant, action, target, time and minimal metadata.

Every tenant-owned record must carry an unambiguous school/tenant scope. Authorization must be checked server-side for every read and write; hiding UI controls is not authorization.

## 6. Role and permission model

- **Teacher:** access own workspace and assigned classes; create/edit own drafts; access only authorized learner records; share only within school policy.
- **Department/grade lead:** access only explicitly delegated team resources and review queues; no blanket access to private teacher reflections.
- **School administrator:** manage memberships, assignments and school resources; learner-data access only where the role and lawful school purpose require it.
- **Parent/guardian:** no teacher workspace access; any family portal is a separate, linked-child, least-privilege surface.
- **Learner:** only learner-facing content explicitly released to their class/account.
- **SEM support operator:** no routine access to school content; time-limited, audited, approved support access where technically and legally appropriate.

Membership revocation must take effect promptly. Cross-school access must be denied unless a user has a separately granted role in each school.

## 7. AI assistant contract

The assistant receives only the context necessary for the requested task:

- class/grade and subject (prefer aggregate or non-identifying context);
- curriculum jurisdiction and selected competency references;
- content language and preferred response language;
- lesson duration, resources and teacher-selected pedagogical approach;
- explicit learner-support constraints only when needed and authorized.

The assistant must:
- ask for missing critical context rather than silently inventing it;
- distinguish fact, source quotation, inference and creative example;
- cite or identify source materials where available;
- provide multiple approaches rather than a single mandated method;
- make generated output editable and explain key assumptions;
- refuse or redirect requests that expose private learner data or create unsafe content;
- never autonomously message families, publish media, change student records or make disciplinary/high-stakes decisions.

Teacher feedback may improve future suggestions, but private student information and private reflections must not be used for model training without a separate lawful, transparent consent basis.

## 8. Multilingual and localization architecture

- Store content language separately from interface language and user preference.
- Preserve original text and maintain translations as linked, versioned variants rather than overwriting source content.
- Use locale-aware dates, numerals, fonts, text direction and search normalization.
- Maintain a curriculum terminology glossary per language and jurisdiction, with human-reviewed entries.
- Record translation provenance (human, machine-assisted, model/version, reviewer and date).
- Flag low-confidence or culturally sensitive translations for human review.
- Allow a lesson to contain more than one language where the teacher intentionally uses translanguaging.

Initial language coverage: English, Afaan Oromoo, Amharic and Tigrigna. Do not claim equal quality until each language has passed native-speaker and educator review.

## 9. Security, privacy and child protection

1. Enforce tenant isolation and role-based access on the server/database, not only in the browser.
2. Use secure authentication, short-lived sessions where supported, and explicit account-switch/logout lifecycle handling.
3. Encrypt transport and use platform-managed encryption at rest; keep secrets out of client bundles and repository history.
4. Minimize learner PII in AI prompts, logs, analytics, generated assets and exports.
5. Require documented school authority and appropriate consent before capturing or using student photos, voices or classroom recordings.
6. No public student-identifiable media by default. Apply review, consent, retention and takedown controls.
7. Restrict support notes and sensitive learner records to narrowly authorized staff; audit every access.
8. Define retention and deletion schedules, including backups and generated derivatives.
9. Provide data export, correction and deletion workflows subject to school/legal obligations.
10. Threat-model prompt injection in uploaded materials and treat all source documents as untrusted data, never executable instructions.
11. Rate-limit generation, validate file types/size, scan uploads where feasible and isolate media processing.
12. Maintain incident response, audit review and vulnerability disclosure procedures.

**Sync integration gate:** do not connect the teacher workspace to the IndexedDB outbox prototype until account isolation, revision/conflict behavior, tombstone recovery, real Supabase JWT/PostgREST/RLS/grants and backup/restore are validated in a disposable environment and separately approved. The current sync PR is not proof of production readiness.

## 10. Technical architecture and integration

Recommended logical layers:

- **Client workspace:** responsive web UI, accessible on desktop and mobile; local drafts only under an explicit, account-scoped offline policy.
- **Application API:** authenticated endpoints that enforce tenant membership, assignment scope and object-level permissions.
- **Domain services:** lesson planning, resource management, assessment, communication and approval interfaces.
- **AI orchestration:** provider-neutral task interface, safety filters, source retrieval, structured outputs and human review state.
- **Data layer:** relational records with tenant keys and server-enforced policies; object storage for files with private-by-default access.
- **Media processing:** asynchronous jobs with isolated workers, quotas, provenance and explicit approval before distribution.
- **Audit/observability:** privacy-minimized operational metrics and immutable security-relevant events.

Avoid direct client writes to privileged tables. Each service contract should specify input validation, authorization, idempotency, audit behavior, error handling and data retention. Keep AI provider and media renderer replaceable.

## 11. MVP delivery sequence

### MVP 0 — foundation
- Confirm existing app structure and authentication model.
- Map current tables, roles, policies and school data sources.
- Create threat model, data classification and permission matrix.
- Establish design tokens, localization framework and audit conventions.

### MVP 1 — teacher daily workflow
- Teacher dashboard.
- Class/subject context from authorized assignments.
- Lesson plan create/edit/version/export.
- AI assistant for lesson drafting with editable suggestions.
- Draft/private status and clear ownership.

### MVP 2 — material transformation
- Private resource upload and metadata.
- Generate worksheet, summary, narration/script and visual lesson drafts.
- Provenance, rights checks, language review and human approval.
- Export approved content; no automatic public publishing.

### MVP 3 — classroom assessment
- Formative checks, question bank and rubrics.
- Teacher-verified results and feedback drafts.
- Class-level summaries with cautious interpretation.

### MVP 4 — school collaboration
- Delegated sharing, review queues and approved communication.
- School resource library and role administration.
- Parent/learner surfaces as separate, independently permissioned modules.

### MVP 5 — resilience and scale
- Offline drafts and synchronization only after sync release gates.
- Low-bandwidth media options, accessibility validation and performance tuning.
- Analytics, curriculum intelligence and professional-learning integrations.

## 12. Acceptance criteria and quality gates

A release candidate is not complete until:

- A teacher can create, edit, version, export and delete a lesson plan.
- Unauthorized users cannot read or mutate another teacher's private drafts or learner records, including by direct API calls.
- A teacher can reject every AI suggestion and still complete the workflow.
- Generated content records its source references, language and review state.
- No generated material is published or sent externally without explicit authorized approval.
- Language variants preserve the source and have review metadata.
- Student-identifiable data is excluded from public outputs and minimized in AI processing.
- Keyboard and screen-reader checks, responsive layouts and low-bandwidth behavior are tested.
- Audit records exist for access to sensitive records and all approvals.
- Automated tests cover tenant isolation, role changes, account switching, malformed inputs, upload limits and failure recovery.
- Backup/export and deletion behavior are documented and tested.
- No production deployment, schema migration or permission change occurs without separate explicit authorization.

## 13. Risks and unresolved decisions

| Decision / risk | Recommended default | Required evidence before finalizing |
|---|---|---|
| Existing schema fit | Adapt to verified schema; do not assume this proposal is current schema | Inventory migrations, tables, RLS and app queries |
| Curriculum jurisdiction | Configurable by school and academic year | Confirm supported curriculum data and licensing |
| Learner identifiers | Use opaque internal references; minimize PII | Data-protection review and school requirements |
| AI providers | Provider-neutral interface; free/open options evaluated by quality and privacy | Language quality, cost, data processing terms |
| Offline support | Lesson drafts first; sync later behind release gates | Sync threat model and disposable real-platform validation |
| Parent messaging | Disabled until consent, recipient linking and policy are implemented | School policy and guardian identity model |
| Student media | Private, opt-in, reviewed and time-limited | Rights/consent and takedown procedure |
| Analytics | Aggregate class insights first | Bias, validity and educator review |

## 14. Immediate engineering tasks

1. Inspect the current application entry points, authentication, class/subject data and existing UI before designing implementation changes.
2. Produce an **implemented / partial / planned / absent** feature inventory mapped to this architecture.
3. Map actual database tables, API calls, authorization rules and file storage; do not infer schema from names.
4. Create a permission matrix and threat model tied to actual endpoints.
5. Select the smallest end-to-end MVP slice: teacher dashboard → assigned class → lesson plan → assistant draft → teacher approval → export.
6. Add tests for the slice before integrating assessment, learner support, messaging or offline sync.
7. Keep this architecture document versioned and update it when verified implementation evidence changes a decision.

## 15. Explicit non-goals for this proposal

This document does not implement application screens, database migrations, AI providers, school integrations, parent messaging, offline sync or publishing. It does not authorize production changes, paid services, deployment or public release. Those require separate engineering plans, verification and approval.
