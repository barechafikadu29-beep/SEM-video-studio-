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


## Exact dynamic message inventory (same inspected page SHA)

The following user-visible messages were extracted from the inline application script. Placeholders in braces below are semantic interpolation slots, not literal application syntax.

### Storage and recovery

- `storage.readFailure`: Browser storage could not be read ({errorName}). Existing saved data could not be verified, so saving, importing and deleting are paused. Restore browser storage access and reload. A recovery export is unavailable until the browser allows saved data to be read.
- `storage.invalidSavedData`: Saved lesson data could not be safely loaded: {reason}. Your original browser data has been preserved. Export a copy before taking recovery action; saving, importing and deleting are paused to prevent overwriting it.
- `storage.writeFailure`: Your changes could not be saved in this browser ({errorName}). The previously saved plans are unchanged. Export a backup, free browser storage if possible, and retry.

### Time allocation

- `time.formatError`: Use one activity per line in the format Activity: minutes (for example, Opening: 5).
- `time.totalMismatch`: Activity time totals {total} minutes; lesson duration is {duration} minutes.

### Objective alignment

- `alignment.unknownObjective`: Objective reference {reference} is not in the objective list.
- `alignment.activityFormat`: Activity line {line} must be: Activity title | objective numbers (for example: Group discussion | 1,2).
- `alignment.assessmentFormat`: Assessment line {line} must be: Evidence title | evidence type | objective numbers.
- `alignment.notAssessedFormat`: Not-assessed line {line} must be: objective number | reason.
- `alignment.differentiationFormat`: Differentiation line {line} must be: label | activity | objective numbers (optional) | teacher note (optional).
- `alignment.addObjectivesFirst`: Add learning objectives before linking activities or assessment evidence.
- `alignment.activityNeedsTitleAndRefs`: Activity line {line} needs a title and objective numbers.
- `alignment.assessmentNeedsFields`: Assessment line {line} needs a title, evidence type and objective numbers.
- `alignment.notAssessedNeedsReason`: Not-assessed line {line} needs an objective number and a reason.
- `alignment.conflictingAssessment`: Objective {objective} cannot be both assessed and marked intentionally not assessed.
- `alignment.missingActivity`: Objective {objective} has no linked activity yet.
- `alignment.missingEvidence`: Objective {objective} has no assessment evidence linked yet; add a reason if intentionally not assessed.
- `alignment.noGaps`: No alignment gaps detected in the structured entries. Teacher review is still required.

### Backup import and confirmation

- `backup.deleteConfirm`: Delete this lesson plan from this browser? Export a backup first if you may need it.
- `backup.invalidArray`: Backup must contain an array of no more than 500 lesson plans.
- `backup.invalidPlan`: Invalid lesson plan at item {index}.
- `backup.unsupportedFields`: Unsupported fields in lesson plan {index}.
- `backup.invalidField`: Invalid or oversized {field} field in lesson plan {index}.
- `backup.requiredFields`: Each imported plan needs a title and learning objectives.
- `backup.invalidDuration`: Lesson duration must be between 1 and 600 minutes.
- `backup.invalidTimeAllocation`: Invalid activity time allocation in lesson plan {index}: {reason}
- `backup.invalidStatus`: Invalid lesson-plan status.
- `backup.invalidId`: Invalid lesson-plan ID.
- `backup.duplicateIds`: Duplicate lesson-plan IDs are not allowed.
- `backup.invalidUpdatedAt`: Invalid lesson-plan update date.
- `backup.invalidAlignment`: Invalid objective alignment in lesson plan {index}: {reason}
- `backup.invalidDifferentiation`: Invalid differentiation in lesson plan {index}: {reason}
- `backup.importPaused`: Import is paused because existing saved data could not be validated. Export the original data before recovery.
- `backup.tooLarge`: Backup file exceeds the 5 MB limit.
- `backup.mergeConfirm`: Merge {count} validated lesson plans with plans already saved in this browser?
- `backup.mergeSuccess`: Backup merged successfully.
- `backup.genericFailure`: Could not import backup. No saved plans were changed.

### Implementation note

This inventory is intentionally broader than the static label table. It covers the messages most likely to be missed if only HTML labels are translated. Before runtime localization, perform a final source scan for every user-visible string, including browser-native `alert()`/`confirm()` text, button labels inserted by `render()`, placeholders, status labels, and any text emitted by the objective-alignment and differentiation validators. Preserve numeric limits and validation meaning exactly across locales.


## Runtime integration gate discovered during follow-up inspection

The locale helpers in PR #127 are CommonJS modules (`.cjs`) that use `require()` and `module.exports`. The inspected Teacher Assistant page at PR #67's exact head is a static HTML page with ordinary script tags and inline browser JavaScript; it does not load these CommonJS modules. Therefore, the helper tests passing in Node do not prove that the helpers can run in the browser. A browser integration must first provide an explicit browser-compatible loading boundary (for example, a small browser adapter or a deliberate UMD-compatible module), then test that boundary in Chromium. Do not add a bare script tag for a `.cjs` file and assume it will work.

The current resolver test file contains sample Afaan Oromoo, Amharic and Tigrigna strings for Unicode-preservation tests. Those fixtures are not a reviewed translation catalogue and must not be presented as approved UI copy. The page's complete static and dynamic message inventory above has no verified translation approval attached. Until qualified reviewers approve the full message set, a locale selector that claims to switch the interface into those languages would be misleading. Keep the visible interface in English rather than exposing incomplete or unreviewed translations.

Before a runtime UI PR is opened, its acceptance gate is:

1. Reconcile the PR #67 page with the PR #122 resolver and PR #127 preference helper without changing the lesson `#language` control or its serialized `language` value.
2. Add a browser-compatible module boundary and browser-level tests for it; Node-only CommonJS tests are not sufficient.
3. Obtain reviewer-approved dictionaries for every user-visible static and dynamic string, or clearly limit the UI to locales whose complete copy is approved.
4. Verify preference reload persistence, keyboard navigation, preference storage read/write failures, and exact preservation of the existing `sem_teacher_plans_mvp_v1` value and lesson records.
5. Keep the implementation isolated and Draft; do not deploy or publish it.


## Source-verified dynamic message inventory (2026-12-10)

This supplemental pass inspected `teacher-assistant-mvp/index.html` at base commit `35ccda7cbd76a972b8ac7a05dd47c1273140c5c0` (blob `8c091596c6c47e497510c4d4125be2343c383c52`). The following are exact English source literals or exact stable prefixes; bracketed text is a translator-facing placeholder description, not a runtime token. Keep interpolation values intact and do not translate IDs, numbers, field names, or file extensions.

### Storage and recovery

- `Browser storage could not be read ([error name or storage error]). Existing saved data could not be verified, so saving, importing and deleting are paused. Restore browser storage access and reload. A recovery export is unavailable until the browser allows saved data to be read.`
- `Saved lesson data could not be safely loaded: [validation error]. Your original browser data has been preserved. Export a copy before taking recovery action; saving, importing and deleting are paused to prevent overwriting it.`
- `Your changes could not be saved in this browser ([error name or storage error]). The previously saved plans are unchanged. Export a backup, free browser storage if possible, and retry.`

### Activity time allocation

- `Use one activity per line in the format Activity: minutes (for example, Opening: 5).`
- `Activity time totals [calculated total] minutes; lesson duration is [lesson duration] minutes.`

### Objective alignment and differentiation

- Validation messages are raised with field-specific prefixes: `Objective reference `, `Activity line `, `Assessment line `, `Not-assessed line `, and `Differentiation line `.
- Backup import wraps nested validation errors with `Invalid objective alignment in lesson plan [item number]: ` and `Invalid differentiation in lesson plan [item number]: `.

These prefixes are concatenated with validator details. Translate the complete user-facing result at the message-construction boundary; do not translate a prefix in isolation if it produces an awkward or grammatically incorrect sentence.

### Backup validation and import

- `Backup must contain an array of no more than 500 lesson plans.`
- `Invalid lesson plan at item [item number].`
- `Unsupported fields in lesson plan [item number].`
- `Invalid or oversized [field name] field in lesson plan [item number].`
- `Each imported plan needs a title and learning objectives.`
- `Lesson duration must be between 1 and 600 minutes.`
- `Invalid activity time allocation in lesson plan [item number]: [allocation detail]`
- `Invalid lesson-plan status.`
- `Invalid lesson-plan ID.`
- `Duplicate lesson-plan IDs are not allowed.`
- `Invalid lesson-plan update date.`
- `Import is paused because existing saved data could not be validated. Export the original data before recovery.`
- `Backup file exceeds the 5 MB limit.`
- Confirmation: `Merge [number] validated lesson plans with plans already saved in this browser?`
- Success: `Backup merged successfully.`
- Fallback failure: `Could not import backup. No saved plans were changed.`

### Other action and state messages

- Delete confirmation: `Delete this lesson plan from this browser? Export a backup first if you may need it.`
- Form headings: `Create a lesson plan` and `Edit lesson plan`.
- Saved count is generated as `[number] saved`; it must be treated as a pluralization-aware message, not concatenated English.
- Empty state: `Your saved plans will appear here.`

### Coverage implications

1. The inventory now distinguishes static page copy from runtime-generated validation, recovery, confirmation, count and status messages.
2. Future dictionaries should use parameterized message functions (for example, item number and field name) rather than translating concatenated English fragments.
3. Add tests for every recovery/validation branch in all supported interface locales, while asserting that the underlying saved bytes and confirmation ordering remain unchanged.
4. This remains documentation only. No translation is claimed, no runtime locale behavior is changed, and no lesson data, storage key, authentication, or production service is touched.
