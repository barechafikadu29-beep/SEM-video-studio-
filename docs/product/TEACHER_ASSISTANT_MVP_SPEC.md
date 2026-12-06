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

### 4.3.1 Objective–activity–assessment alignment

Use an editable alignment map so teachers can see whether each lesson objective is actually taught and checked, rather than relying on a generic lesson-quality score.

For each teacher-selected objective, the planner should expose:
- **Objective:** the exact teacher-authored learning outcome; optionally suggest a clearer, observable wording while retaining the original for comparison.
- **Learning evidence:** what a learner would say, make, demonstrate, solve or explain to show progress toward that objective.
- **Learning activity:** the specific teacher and learner actions that give learners a reasonable opportunity to develop that evidence.
- **Formative check:** the prompt, task or observation cue that elicits the evidence during or at the end of the lesson.
- **Success criteria:** concise, observable features the teacher can use to interpret the evidence; avoid implying that one response proves mastery.

Alignment rules:
- Every assessment item and rubric criterion must link to at least one stated objective; flag unlinked items for teacher review rather than silently assigning an objective.
- Every objective should have at least one planned learning opportunity and at least one formative check, or be explicitly marked by the teacher as not assessed in this lesson.
- Keep objective wording, activities, question stems, answer keys and rubric criteria semantically consistent. Flag a mismatch for review; do not rewrite teacher content without consent.
- Allow one activity or assessment item to support multiple objectives when the teacher confirms the links.
- Do not require a single taxonomy, verb list, teaching method or assessment format. Suitability depends on subject, grade, language, context and the teacher's intended outcome.
- Distinguish planned evidence from observed learner evidence. The planner may help design a check, but it must not claim learners achieved an objective without teacher-entered evidence.

Acceptance:
- The teacher can inspect and edit every objective-to-activity and objective-to-check link.
- The preview identifies objectives with no learning opportunity, objectives without a check, and assessment items with no objective link.
- A changed objective prompts a visible review of its linked activities, checks and criteria; no dependent content is silently treated as still aligned.
- A teacher can intentionally retain an unassessed objective with an explicit note, without the system inventing evidence.
- Alignment warnings are explanatory and non-blocking unless the teacher requests a stricter local checklist; they are not a numeric teacher or learner rating.

**Objective-alignment acceptance scenarios**

These proposed acceptance scenarios belong to the objective–activity–assessment alignment requirements above. They are implementation tests, not evidence that the feature already exists.

| ID | Scenario | Expected behavior |
|---|---|---|
| ALIGN-001 | Objective linked to an activity and formative check | Both links are visible and teacher-editable |
| ALIGN-002 | Objective has no learning activity | Show a clear missing-learning-opportunity warning |
| ALIGN-003 | Objective has an activity but no formative check | Show a separate missing-check warning |
| ALIGN-004 | Assessment item has no objective link | Flag it; never silently assign an objective |
| ALIGN-005 | One activity or check supports multiple objectives | Preserve each teacher-confirmed link |
| ALIGN-006 | Objective wording changes after linking | Mark dependent content for review; do not silently assert continued alignment |
| ALIGN-007 | Teacher marks an objective intentionally not assessed | Preserve the teacher's note; do not claim achievement |
| ALIGN-008 | Objective with linked content is removed | Explain affected links and request a teacher decision |
| ALIGN-009 | Alignment is saved, exported and imported | Preserve stable IDs and valid links without duplication |
| ALIGN-010 | Imported alignment has duplicate or dangling IDs | Reject or quarantine before changing saved lesson data |
| ALIGN-011 | Objective and assessment use Afaan Oromoo or Amharic | Preserve meaning, script, numerals and teacher wording; no silent translation |
| ALIGN-012 | No learner evidence has been entered | Show planned checks only; no mastery or progress claims |

Implementation evidence should include unit tests for link integrity and invalidation, browser tests for editing and backup round-trips, accessibility checks for warnings, and separate human-reviewed language results for English, Afaan Oromoo and Amharic.

The system must distinguish planned evidence from observed evidence. A lesson plan describes intended learning opportunities and checks; it is not evidence that learners achieved the objective. These checks must not introduce mandatory pedagogy, learner diagnoses, automatic high-stakes grading or numeric teacher/learner ratings.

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

## 12. Recommended implementation backlog (proposal)

The first implementation should be a small, useful vertical slice. It must work without an AI provider and must not require learner personal data. This backlog is a proposal for sequencing, not evidence that the features already exist.

### Slice A — Manual-first lesson planning

1. **Workspace shell:** responsive teacher home, clear draft status and accessible navigation.
2. **Teaching context form:** grade/age band, subject, topic, language, duration, objectives and available resources; validate required fields and preserve entered values after validation errors.
3. **Lesson-plan editor:** editable sections for objectives, sequence, teacher/learner actions, materials, differentiation and formative checks.
4. **Time consistency:** show section totals and warn when they do not match the lesson duration; never silently rewrite teacher-entered times.
5. **Local persistence:** save drafts locally with explicit saved/pending/failed status; handle quota and storage errors without clearing existing drafts.
6. **Export:** printable and editable output with language, source references and draft status; do not imply approval or official curriculum endorsement.
7. **Regression suite:** refresh, browser restart, offline transition, storage failure, malformed draft and repeated-save tests.

**Slice A acceptance:** a teacher can create, edit, save, reopen and export a lesson plan with no AI service, account migration or learner record. Existing workspace data remains unchanged.

### Slice B — Optional AI assistance

1. Add a provider-neutral interface behind a feature flag; the manual workflow remains available when disabled.
2. Send only the minimum teacher-provided context needed for the requested task; do not include learner identifiers.
3. Label generated sections as suggestions and expose assumptions and source references.
4. Allow section-level accept, edit, regenerate and reject actions.
5. Record provider/model metadata and a safe generation status without storing credentials in browser data.
6. Add bounded usage, rate limits and a zero-paid default. Paid use requires separate approval.
7. Test wrong facts, invented citations, unsafe classroom advice, timeout, duplicate clicks and provider unavailability.

**Slice B acceptance:** no generated text is treated as authoritative; teachers retain control of every section; provider failure never blocks manual editing or destroys a saved draft.

### Slice C — Differentiation and assessment

1. Add editable adaptation suggestions for readiness, language, pace, accessibility and resource constraints.
2. Add objective-linked formative questions and separate answer keys.
3. Add editable rubrics with observable criteria.
4. Validate question/answer consistency and flag ambiguity for teacher review.
5. Test age suitability, bias, language quality and the ability to remove every suggestion.

**Slice C acceptance:** no automatic grading, learner diagnosis or high-stakes decision; generated materials remain drafts pending teacher review.

### Slice D — Source-material transformation and multilingual review

1. Add source metadata and rights/permission notes before file transformation.
2. Preserve source/edition/page references supplied by the teacher.
3. Link translations to source versions; never overwrite the source language.
4. Add human reviewer assignment and correction history for English, Afaan Oromoo and Amharic.
5. Test terminology, numerals, mathematical notation, font rendering, copy/paste and PDF export.

**Slice D acceptance:** each language version has traceable provenance and human review before classroom distribution.

### Cross-slice engineering gates

- Keep application changes separate from documentation-only PRs and from the isolated sync/migration prototypes.
- Before introducing server persistence, approve the tenant identity and authorization design and test cross-tenant denial in a disposable environment.
- Do not add production tables, RLS policies, grants, sign-in migrations or live data changes under this backlog.
- Do not introduce learner records until purpose, consent/authorization, retention, access and incident processes are approved.
- Every slice needs unit and browser tests, keyboard/accessibility checks, responsive/mobile review, export checks and a rollback note.
- Mark each capability Planned, Implemented, CI verified, Reviewed or Production approved; never infer one status from another.


## 13. Multilingual quality-assurance plan (proposal)

This section defines how the first language-quality pilot should be evaluated. It is a test plan, not a claim that any language model or translation is already validated.

### 13.1 Build a small, permissioned evaluation set

Create a versioned set of teacher-reviewed examples for English, Afaan Oromoo and Amharic. Use synthetic classroom scenarios or materials the school has permission to use. Do not include identifiable learner records.

Each example should record:
- Stable case ID, language, subject, grade/age band and task type.
- Source text or prompt, including source language and permission/provenance note.
- Expected meaning, required terminology and any unacceptable meaning changes.
- Reviewer notes and a severity label for likely errors.
- Evaluation-set version and reviewer sign-off date.

Include examples from lesson planning, instructions, assessment questions and answer keys, explanations, vocabulary, parent communication drafts and source-material summaries. Include short and long text, mixed numerals, dates, names, tables, mathematical notation and code-switching where naturally appropriate.

### 13.2 Required checks for every language

| Dimension | What reviewers check | Failure examples |
|---|---|---|
| Meaning fidelity | Intended facts, instructions and relationships remain intact | Negation omitted; cause/effect reversed |
| Grammar and naturalness | Output is understandable and natural for the intended audience | Unnatural literal translation; broken agreement |
| Terminology | Subject and curriculum terms match the approved glossary or are flagged | Same term translated inconsistently within one resource |
| Age and grade suitability | Vocabulary, sentence complexity and examples fit the selected grade | Adult-level wording in early-grade material |
| Assessment integrity | Question, options, key and explanation agree | Correct answer absent from options; key contradicts question |
| Cultural/contextual fit | Examples are respectful and locally intelligible | Unexplained foreign assumptions or stereotypes |
| Script and rendering | Characters, punctuation, directionality where relevant and line breaks render correctly | Missing glyphs, clipped text, broken copy/paste |
| Source fidelity | Source claims and references are preserved without invented citations | Fabricated page number or unsupported claim |

### 13.3 Review workflow

1. A teacher selects a case and records the expected teaching purpose.
2. The system generates or translates a draft and stores its source/version relationship.
3. A fluent reviewer checks meaning, grammar, terminology and grade suitability independently of the generation step.
4. A subject reviewer checks factual and assessment correctness where the case is subject-specific.
5. Disagreements are recorded with the case ID and resolved by a designated language/subject lead.
6. Corrections are added to a new evaluation-set version; prior results remain reproducible.
7. Only reviewed cases may be used as approved examples. A passing score does not authorize unattended classroom distribution or public publication.

### 13.4 Severity and release gates

- **Critical:** meaning reversal, unsafe/discriminatory content, fabricated source attribution, or answer-key error likely to mislead teaching. Any critical error blocks the affected task/language release until corrected and retested.
- **Major:** materially incorrect terminology, grade mismatch, missing essential instruction or meaning loss. Major errors require correction and targeted regression before release.
- **Minor:** stylistic awkwardness or formatting defect that does not change meaning. Track and prioritize; do not conceal it from reviewers.

Report results separately by language, subject, grade band and task type. Do not average away a weak language result by combining it with stronger languages. Publish sample size, reviewer qualifications, unresolved disagreements and known limitations with every evaluation report.

The owner and language leads must set numerical pass thresholds after inspecting the pilot baseline. Do not invent a universal accuracy percentage before the evaluation set and review rubric are calibrated.

### 13.5 Regression and drift monitoring

- Keep a fixed, versioned regression subset so model/provider changes can be compared.
- Add a regression case for each confirmed critical or major defect.
- Re-run the subset after prompt, glossary, model, provider or translation-pipeline changes.
- Keep source and translated versions linked; do not silently replace reviewed translations.
- If a change causes regression in one language, disable that affected capability or revert to the last reviewed version while retaining manual editing.
- Store only the minimum prompt/output data needed for quality review, with approved retention and access controls.