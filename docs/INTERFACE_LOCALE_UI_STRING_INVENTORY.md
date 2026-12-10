# Teacher Assistant interface locale — verified UI string inventory

Status: implementation preparation; this document does not change runtime behavior.

## Inspection baseline

- Repository: `barechafikadu29-beep/SEM-video-studio-`
- Base branch: `sem-teacher-assistant-playwright-objective-roundtrip` (PR #67)
- Inspected base commit: `89ee4f22e29cde29d3e403bd3b8c5f802e3783a6`
- Page: `teacher-assistant-mvp/index.html`
- Existing lesson language control: `#language`, visible label **Working language**. Its selected value is stored in the lesson record's existing `language` property. It is not an interface-locale control.
- Lesson storage key: `sem_teacher_plans_mvp_v1`.

This inventory is grounded in the page at the exact base commit above. It is a starting point for translation work, not a claim that translations have been completed.

## Translation key inventory

The implementation should use stable keys rather than matching visible text at runtime. The English column records the current wording to translate and review.

| Suggested key | Current English text | Notes |
|---|---|---|
| app.brand | SEM • LEARN • LAUGH • GROW | Brand line; preserve brand identity |
| app.title | Teacher Assistant | Page heading |
| app.subtitle | A teacher-controlled lesson planning workspace | Teacher-autonomy statement |
| action.newPlan | ＋ New plan | Header action |
| action.exportBackup | Export backup | Header action |
| action.printPlan | Print plan | Header action |
| notice.prototype | This first planner saves only in this browser. It does not sync to SEM cloud, generate AI content, or publish anything. Do not enter identifiable student information or confidential school data. Your teaching method and final decisions remain yours. | Safety/privacy notice; translate completely and accurately |
| section.createLesson | Create a lesson plan | Form heading |
| status.draftWorkspace | Draft workspace | Status tag |
| field.planTitle | Plan title | Input label |
| field.workingLanguage | Working language | Lesson language, not interface locale |
| field.curriculum | Country / curriculum | Input label |
| field.grade | Grade / learner level | Input label |
| field.subject | Subject | Input label |
| field.topic | Topic / unit | Input label |
| field.duration | Duration (minutes) | Input label |
| field.timeAllocation | Activity time allocation (optional, one activity per line) | Input label |
| field.status | Status | Input label |
| field.context | Learner context (avoid names or identifying details) | Privacy-sensitive guidance |
| field.objectives | Learning objectives / success criteria | Input label |
| field.prior | Prior knowledge and likely misconceptions | Input label |
| field.materials | Resources and preparation | Input label |
| field.approach | Your chosen teaching approach / style | Preserve teacher choice |
| field.activities | Lesson sequence and learning activities | Input label |
| field.differentiate | Differentiation, inclusion and support | Input label |
| field.assessment | Formative assessment and feedback | Input label |
| field.alignmentObjectives | Objective alignment (optional) | Input label |
| field.alignmentActivities | Activities linked to objectives (optional) | Input label |
| field.alignmentAssessments | Assessment evidence linked to objectives (optional) | Input label |
| field.alignmentNotAssessed | Objectives intentionally not assessed (optional) | Input label |
| field.differentiationVariants | Teacher-designed lesson variants (optional) | Preserve teacher authorship |
| field.alignmentNotes | Alignment review notes (optional) | Input label |
| field.reflection | After-lesson reflection (complete after teaching) | Input label |
| action.saveLesson | Save lesson plan | Form submit |
| action.clearForm | Clear form | Form action |
| section.myPlans | My lesson plans | Sidebar heading |
| action.importBackup | Import backup | Sidebar action |
| message.emptyPlans | Your saved plans will appear here. | Empty state |
| message.localStorage | Saved plans stay in this browser on this device. Export a backup regularly. Clearing browser data may remove them. | Data-retention notice |
| footer.prototype | SEM Teacher Assistant MVP • Local prototype • Human-led planning, review and decisions | Footer |

## Dynamic and validation messages still requiring inventory

The page also emits dynamic messages from JavaScript. These must be extracted and translated in a later implementation rather than left as accidental English islands. The verified categories include:

- Storage read, write, corrupt-data and recovery notices.
- Activity-time allocation format and total mismatch errors.
- Objective-alignment validation and status summaries.
- Differentiation input validation.
- Backup size, JSON, schema, lesson-field, duplicate-ID and import validation errors.
- Import confirmation and success messages.
- Delete confirmation.
- Saved-plan count and generated status text.

The current application uses native browser `confirm()` and `alert()` for some flows. A future localization change must translate their message strings too; it must not silently change their safety or confirmation behavior.

## Translation workflow and acceptance rules

1. Ask qualified Afaan Oromoo, Amharic and Tigrigna reviewers to supply and approve each translation. Do not machine-fill these dictionaries and label them reviewed.
2. Preserve meaning, privacy warnings, teacher autonomy and distinctions between interface language and lesson working language.
3. Keep English as the per-key fallback when a reviewed translation is missing.
4. Keep interface preference under `sem_interface_locale_v1`; never add it to lesson records or touch `sem_teacher_plans_mvp_v1`.
5. Add a separate, visibly labelled interface-language selector. Do not repurpose `#language`.
6. Browser tests must verify preference persistence, keyboard access, storage failure behavior and byte-for-byte preservation of lesson storage and the lesson's `language` field.
7. Do not claim a locale is fully supported until all visible static and dynamic interface strings have reviewed translations.

## Scope boundary

Documentation only. No runtime code, lesson data, storage, Supabase, authentication, deployment, publishing or paid infrastructure is changed by this inventory.
