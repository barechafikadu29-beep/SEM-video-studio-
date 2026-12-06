# SEM Teacher Assistant MVP — Product and Acceptance Specification

**Status:** Draft proposal for owner review  
**Version:** 0.1 · **Date:** 2026-12-06  
**Relationship:** Implements the Teacher Assistant workstream in `MASTER_ROADMAP.md`; this document does not authorize production deployment, paid providers, or learner-data migration.

## 1. Product outcome

Give teachers a dependable, editable teaching assistant that reduces preparation work while preserving teacher judgment. It should help teachers plan, differentiate, teach, assess and reflect—not prescribe one teaching method or replace professional decisions.

The MVP should be useful even when AI generation is unavailable: teachers must be able to create, edit, save, duplicate and export their own work manually.

## 2. MVP users and permissions

| Role | MVP capability | Boundary |
|---|---|---|
| Teacher | Create and manage own teaching workspace, plans, activities and assessments | Own workspace and explicitly assigned classes only |
| School administrator | Configure school context and assign classes/subjects/teachers | One school tenant; no automatic access to private teacher drafts |
| Reviewer / mentor | View items explicitly shared for observation or review; leave feedback | Shared items only |
| Platform administrator | Manage platform configuration and support | Separate, audited platform-level permission |

For the first pilot, avoid collecting learner names or sensitive profiles unless a specific workflow requires them and the school has approved the purpose, access and retention rules. Use anonymized learner examples by default.

## 3. Core teacher workflow

1. **Set teaching context:** grade/age band, subject, topic, language, duration, class size range, learning objectives, available materials and relevant curriculum edition/reference (if supplied).
2. **Add source material (optional):** teacher-provided notes, lesson text or permitted extracts. Record title, author/source, edition and page/section when known.
3. **Choose a task:** lesson plan, differentiated activities, explanation, formative assessment, rubric, feedback, reflection or parent communication draft.
4. **Review the proposal:** show assumptions, source links and uncertainty. The teacher can edit, regenerate a section, reject or write from scratch.
5. **Adapt:** provide options for different readiness levels, language needs, accessibility and available resources without labeling learners or making unsupported diagnoses.
6. **Save and export:** save locally or to the authorized workspace; export editable/printable output. Clearly show whether the work is saved locally, synced or still pending.
7. **Reflect (optional):** teacher records what worked, evidence observed and next steps. AI may summarize teacher-entered notes but must not invent classroom observations.

## 4. MVP functional modules

### 4.1 Lesson planning
Required inputs:
- Grade or age band; subject; topic.
- Lesson duration and class context.
- One or more teacher-selected learning objectives.
- Teaching language and optional additional language.
- Available resources and constraints.
- Optional curriculum/source references.

Required output:
- Objectives linked to activities and assessment checks.
- A flexible sequence with estimated time, teacher actions, learner actions and materials.
- More than one pedagogical approach where appropriate (e.g. explicit explanation, inquiry, discussion, demonstration, practice or project work).
- Differentiation and accessibility suggestions.
- Formative checks and a closing/retrieval activity.
- Assumptions, source references and editable fields.

Acceptance:
- Teacher can change every section and save without accepting AI suggestions.
- The plan does not invent curriculum standards, textbook pages or source citations.
- Time estimates are visible and adjustable; section times can be checked against total lesson duration.
- A plan remains clearly marked Draft until the teacher chooses to share or export it.

### 4.2 Differentiation and inclusive activities
Support optional adaptations for:
- Prior knowledge and readiness.
- Language proficiency and multilingual scaffolding.
- Pace, additional practice and extension.
- Accessibility needs and low-resource classrooms.
- Individual, pair, group and whole-class participation.

Acceptance:
- Suggestions describe supports and choices, not fixed labels or diagnoses.
- The teacher can remove any adaptation and provide their own.
- Avoid assumptions that a learner has a disability, home language, family resource or ability level unless the teacher explicitly provides relevant context.

### 4.3 Assessment and feedback
MVP item types:
- Multiple choice, matching, short answer, oral prompt, practical task and open response.
- Answer key and explanation where appropriate.
- Simple rubric with observable criteria and performance descriptions.
- Formative checks tied to the stated learning objectives.

Acceptance:
- Every generated item has an intended objective and grade/age suitability.
- Answer keys are internally consistent with the question.
- Ambiguous questions are flagged for teacher review.
- No learner marks or progress are generated from imagined evidence.
- Teacher can edit, reorder, remove and export questions and keys separately.

### 4.4 Teaching-material transformation
Transform teacher-provided content into:
- Plain-language explanations and examples.
- Step-by-step demonstrations.
- Discussion prompts and classroom activities.
- Short scripts/storyboards for narration or video.
- Revision notes, vocabulary lists and quizzes.

Acceptance:
- Preserve the meaning of source material and identify additions as examples or creative explanations.
- Show source title and page/section where supplied.
- Do not reproduce entire copyrighted works or imply that user-provided material grants SEM broader publishing rights.
- Teacher approval is required before classroom distribution or public media creation.

### 4.5 Reflection and professional learning
Provide a private reflection template:
- Intended objective.
- What the teacher observed (teacher-entered evidence).
- Which learners/activities appeared engaged, using non-identifying notes by default.
- What was difficult and possible contributing factors.
- One change to try next time.

Acceptance:
- AI may organize or summarize the teacher's notes but must distinguish summary from inference.
- Never claim to have observed the lesson or measured learner outcomes.
- Reflection remains private unless the teacher explicitly shares it.

## 5. Language and localization requirements

Initial language priorities: English, Afaan Oromoo and Amharic. Each language is a first-class interface and content language.

- Store the source language and each translated version separately with version history.
- Preserve names, numerals, mathematical notation, curriculum terms and meaning.
- Use a subject/grade glossary with teacher-editable terminology.
- Flag uncertain translations and region-specific terms for human review.
- Do not silently replace a source version when translating.
- Test font rendering, punctuation, line wrapping, search, copy/paste and PDF export for each language.
- A translated output must pass human language review before it is marked ready for classroom use or publication.

Tigrigna and other languages remain expansion targets until quality review and resources are available.

## 6. AI behavior and evidence policy

- AI output is a proposal, never an instruction or authoritative curriculum ruling.
- Prefer supplied curriculum documents and approved sources; identify the exact source and section when available.
- If the source is missing or unclear, say so and ask the teacher to verify rather than fabricate a citation.
- Separate established evidence, general pedagogical suggestions and creative examples.
- Avoid unsupported claims about learning outcomes or guaranteed effectiveness.
- Do not generate discriminatory, humiliating, violent or physically punitive classroom practices.
- Offer positive, respectful, age-appropriate classroom management approaches.
- Never infer sensitive learner characteristics from names, photos or limited performance data.
- Keep provider prompts free of unnecessary personal data; do not send identifiable learner information to external AI providers by default.

## 7. Data model proposal (logical, not a production schema)

- `teacher_workspace`: owner, tenant, preferences, language and timestamps.
- `teaching_context`: grade/age band, subject, class context, curriculum references and resource constraints.
- `source_material`: title, creator/source, edition, page range, rights/permission note, file reference and language.
- `lesson_plan`: context, objectives, sequence, activities, assessment checks, status and version.
- `assessment_set`: objective links, items, answer key, rubric and version.
- `resource_output`: source link, output type, content, language, review status and version.
- `reflection_note`: teacher-authored observations, next steps, visibility and retention metadata.
- `share_grant`: item, recipient, permitted actions, expiry and revocation state.
- `audit_event`: actor, action, item/version, timestamp and outcome.

Every school-owned record must have server-verified tenant membership. A client-supplied teacher, school or owner ID is never proof of authorization. Private drafts are not visible to school administrators or mentors unless a defined policy and explicit sharing action permit it.

## 8. MVP screens

1. **Teacher home:** recent drafts, pending sync state, create-new actions and saved templates.
2. **Teaching context:** grade/subject/topic/language/objective/resources.
3. **Plan editor:** structured sections, editable text, source references and time totals.
4. **Assessment builder:** item list, answer key, rubric and preview.
5. **Material workspace:** source viewer/metadata beside generated output.
6. **Reflection notebook:** private notes and optional share action.
7. **Review/share panel:** recipient, permission, expiry and revoke controls.
8. **Settings:** preferred languages, glossary, export and privacy controls.

Mobile and low-bandwidth use must be considered from the first usable prototype. Core manual editing and local saving should not depend on an AI provider being online.

## 9. Non-functional requirements

- **Privacy:** data minimization, clear purpose, retention and deletion rules; no public examples from private school data.
- **Security:** server-side authorization, tenant isolation, least-privilege roles, secure sessions and auditable sharing.
- **Reliability:** explicit local/synced/pending/failed states; preserve local drafts when network calls fail.
- **Accessibility:** keyboard navigation, semantic controls, readable contrast, captions/transcripts and scalable text.
- **Interoperability:** export common editable formats and structured data without locking teacher work into one provider.
- **Cost:** provider abstraction, usage visibility, rate limits and quotas; paid generation requires separate owner approval.
- **Traceability:** versions, source references, reviewer feedback and approval history.
- **Maintainability:** modular services, automated tests, documented migrations and reversible changes.

## 10. Pilot and release gates

### Pilot sequence
1. Internal prototype using synthetic or teacher-owned sample content.
2. Small opt-in teacher pilot with no learner personal data.
3. Evaluate preparation time, edit rate, teacher trust, language quality, accessibility and error reports.
4. Correct issues and repeat before adding learner records or school-wide rollout.

### Required evidence before a real pilot
- Teacher interviews and usability review across target subjects and languages.
- Test cases for hallucinated sources, wrong answer keys, unsafe classroom advice and malformed uploads.
- Human review by Afaan Oromoo and Amharic language reviewers.
- Privacy notice, consent/authorization process and retention policy.
- Server-side tenant and role authorization tests in a disposable environment.
- Backup/export and local-save/cloud-failure regression tests.
- Accessibility and low-bandwidth checks.
- Clear support contact and incident/reporting process.

### Explicitly out of MVP
- Automated grading or high-stakes learner decisions.
- Predictive learner profiling or diagnosis.
- Official EMIS replacement or automatic regulatory reporting.
- Unattended public publishing.
- Mandatory AI-generated lesson plans.
- Direct use of identifiable learner photos, voices or records in external AI services.
- Paid AI providers or production infrastructure without separate approval.

## 11. Open decisions for owner review

- Which first pilot cohort: individual teachers, one school, or a small cross-school group?
- Which grade bands and subjects should be tested first?
- Which curriculum edition/source set is authoritative for the pilot?
- Who can see a teacher's private drafts, and what is the default sharing policy?
- Which export formats are essential for the first pilot?
- Which language reviewers and subject reviewers are available?
- What retention and hosting-region requirements apply before any learner data is introduced?

Until these are decided, use the conservative defaults in this specification: teacher-owned drafts, no learner personal data, manual export, optional AI assistance, and human review.
