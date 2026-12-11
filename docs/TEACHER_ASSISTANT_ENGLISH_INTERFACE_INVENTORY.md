# Teacher Assistant English Interface String Inventory

**Status:** source inventory for translation planning; not a translation catalogue and not approved for runtime use.  
**Source snapshot:** \`teacher-assistant-mvp/index.html\` at shared-locale integration commit \`0afcf0e7bdec7fdba6282d4fa171fb997d0953e0\`, plus the objective-alignment and differentiation validators at that same commit.  
**Audience:** translators, teacher reviewers, accessibility reviewers, and maintainers.

## Purpose and boundaries

This document records English user-facing text currently present in the Teacher Assistant MVP. It is intended to make future translation work complete and reviewable. It does not introduce locale switching, change application behavior, or claim that Afaan Oromoo, Amharic, or Tigrigna translations exist or have been approved.

The current lesson working-language control is lesson content metadata, not the interface-language preference. Do not translate its stored values, change the \`#language\` control, or reuse the lesson storage key for interface locale selection. The interface preference key remains \`sem_interface_locale_v1\`; lesson data remains under \`sem_teacher_plans_mvp_v1\`.

## Translation and implementation rules

1. Preserve meaning, teacher agency, and the distinction between a planned activity and evidence of actual learner mastery.
2. Do not translate example names or alter product terms such as SEM without review.
3. Preserve punctuation, line breaks, numbered examples, and Unicode characters.
4. Keep placeholders such as \`{errorName}\`, \`{count}\`, and \`{field}\` unchanged if a later runtime catalogue adopts them. Do not translate placeholder names.
5. Validator implementation errors currently contain internal field paths and identifiers. They are diagnostic output, not polished user-facing messages. Before localizing them, map them to clear, actionable messages that do not expose internal object paths or implementation terminology.
6. Review each translation with fluent speakers and practising teachers in the intended context. Automated key/placeholder checks cannot assess fluency, cultural suitability, reading level, or pedagogical accuracy.
7. No locale selector should become visible until the complete catalogue has been translated and reviewed for all supported locales.

## A. Page identity and orientation

| Key | English source | Context / review note |
|---|---|---|
| \`page.title\` | SEM Teacher Assistant \| Lesson Planner | Browser document title. |
| \`brand.tagline\` | SEM • LEARN • LAUGH • GROW | Brand line; preserve brand and separators. |
| \`page.heading\` | Teacher Assistant | Main page heading. |
| \`page.subtitle\` | A teacher-controlled lesson planning workspace | Preserve teacher control; avoid implying automated decisions. |
| \`notice.prototype.title\` | Prototype notice: | Notice heading. |
| \`notice.prototype.body\` | This first planner saves only in this browser. It does not sync to SEM cloud, generate AI content, or publish anything. Do not enter identifiable student information or confidential school data. Your teaching method and final decisions remain yours. | Privacy and capability boundary. Keep every sentence. |
| \`form.heading.create\` | Create a lesson plan | Initial form heading. |
| \`form.heading.edit\` | Edit lesson plan | Heading when an existing plan is opened. |
| \`status.draftWorkspace\` | Draft workspace | Status tag. |
| \`plans.heading\` | My lesson plans | Saved-plan panel heading. |
| \`plans.count.zero\` | 0 saved | Dynamic count display; replace the number with a count placeholder in a future catalogue. |
| \`plans.empty\` | Your saved plans will appear here. | Empty-state message. |
| \`plans.storage.note\` | Saved plans stay in this browser on this device. Export a backup regularly. Clearing browser data may remove them. | Explain local-only storage and backup risk. |
| \`page.footer\` | SEM Teacher Assistant MVP • Local prototype • Human-led planning, review and decisions | Footer; preserve human-led meaning. |

## B. Actions and controls

| Key | English source | Context / review note |
|---|---|---|
| \`action.newPlan\` | ＋ New plan | Header action; retain plus symbol if appropriate. |
| \`action.exportBackup\` | Export backup | Downloads a local backup. |
| \`action.printPlan\` | Print plan | Opens browser print flow. |
| \`action.savePlan\` | Save lesson plan | Main form submit action. |
| \`action.clearForm\` | Clear form | Starts a blank plan; ensure translation does not imply deleting saved plans. |
| \`action.importBackup\` | Import backup | Opens local file picker. |
| \`action.openPlan\` | Open | Opens a saved plan for editing. |
| \`action.deletePlan\` | Delete | Deletes one saved plan after confirmation. |
| \`status.draft\` | Draft | Lesson-plan status option. |
| \`status.readyForReview\` | Ready for review | Lesson-plan status option. |
| \`status.reviewed\` | Reviewed | Lesson-plan status option. |
| \`language.english\` | English | Existing lesson working-language option; not an interface locale. |
| \`language.afaanOromoo\` | Afaan Oromoo | Existing lesson working-language option; not an interface locale. |
| \`language.amharic\` | Amharic | Existing lesson working-language option; not an interface locale. |
| \`language.tigrigna\` | Tigrigna | Existing lesson working-language option; not an interface locale. |
| \`language.otherMultilingual\` | Other / multilingual | Existing lesson working-language option; not an interface locale. |

## C. Lesson-plan fields

| Key | English source | Context / review note |
|---|---|---|
| \`field.title.label\` | Plan title | Required lesson-plan title. |
| \`field.title.placeholder\` | e.g. Understanding fractions | Example only. |
| \`field.language.label\` | Working language | This is the lesson's working language, not the interface language. |
| \`field.curriculum.label\` | Country / curriculum | Country and curriculum context. |
| \`field.curriculum.placeholder\` | e.g. Ethiopian curriculum | Example only. |
| \`field.grade.label\` | Grade / learner level | Includes non-grade learner levels. |
| \`field.grade.placeholder\` | e.g. Grade 5 | Example only. |
| \`field.subject.label\` | Subject | Subject field. |
| \`field.subject.placeholder\` | e.g. Mathematics | Example only. |
| \`field.topic.label\` | Topic / unit | Lesson topic or unit. |
| \`field.topic.placeholder\` | Lesson topic | Short prompt. |
| \`field.duration.label\` | Duration (minutes) | Numeric lesson duration. |
| \`field.timeAllocation.label\` | Activity time allocation (optional, one activity per line) | Optional; one activity per line. |
| \`field.timeAllocation.placeholder\` | Opening: 5 / Teacher modeling: 10 / Guided practice: 15 / Assessment and closing: 10 | Example lines; line breaks are meaningful. |
| \`field.timeAllocation.help\` | If provided, activity minutes must add up exactly to the lesson duration. | Validation guidance. |
| \`field.status.label\` | Status | Lesson-plan status. |
| \`field.context.label\` | Learner context (avoid names or identifying details) | Privacy reminder; preserve instruction not to include identifying details. |
| \`field.context.placeholder\` | Prior learning, class size range, language needs, learning environment, available technology... | Prompt for non-identifying context. |
| \`field.objectives.label\` | Learning objectives / success criteria | Required objectives. |
| \`field.objectives.placeholder\` | By the end, learners will be able to... | Sentence starter. |
| \`field.prior.label\` | Prior knowledge and likely misconceptions | Prior learning and misconceptions. |
| \`field.prior.placeholder\` | What learners may already know; likely misunderstandings... | Prompt. |
| \`field.materials.label\` | Resources and preparation | Materials and preparation. |
| \`field.materials.placeholder\` | Textbook, locally available materials, board, visuals, digital resources... | Prompt; local availability matters. |
| \`field.approach.label\` | Your chosen teaching approach / style | Teacher selects the approach. |
| \`field.approach.placeholder\` | Choose any approach that fits your learners and context. SEM does not prescribe one method. | Explicitly avoids prescribing a single method. |
| \`field.activities.label\` | Lesson sequence and learning activities | Planned lesson flow. |
| \`field.activities.placeholder\` | Opening / connection; teacher and learner activities; guided practice; independent or collaborative work; closing... | Prompt. |
| \`field.differentiate.label\` | Differentiation, inclusion and support | Inclusive support. |
| \`field.differentiate.placeholder\` | Ways to support different readiness levels, language needs, accessibility and participation... | Avoid fixed learner labels. |
| \`field.assessment.label\` | Formative assessment and feedback | Formative evidence and feedback. |
| \`field.assessment.placeholder\` | Questions, observation, exit ticket, demonstration, feedback and evidence of learning... | Prompt. |
| \`field.reflection.label\` | After-lesson reflection (complete after teaching) | Reflection occurs after teaching, not before. |
| \`field.reflection.placeholder\` | What worked? What evidence did you notice? What will you adjust next time? | Reflective prompt. |

## D. Objective alignment and teacher-designed variants

| Key | English source | Context / review note |
|---|---|---|
| \`alignment.objective.label\` | Objective alignment (optional) | Optional structured alignment. |
| \`alignment.objective.help\` | Add one learning objective per line. The planner assigns references automatically: 1, 2, 3... | References are assigned by line order. |
| \`alignment.objective.placeholder\` | One objective per line. Example: / Compare two fractions / Explain which fraction is larger | The slash separators represent separate lines in the HTML placeholder. |
| \`alignment.activity.label\` | Activities linked to objectives (optional) | Optional activity-to-objective links. |
| \`alignment.activity.help\` | Use the objective numbers shown by the order above. One activity can support several objectives. | Explain numbering and many-to-many links. |
| \`alignment.activity.placeholder\` | One activity per line: Activity title \| objective numbers / Fraction-strip comparison \| 1,2 / Pair explanation \| 2 | Preserve pipe delimiter in examples. |
| \`alignment.assessment.label\` | Assessment evidence linked to objectives (optional) | Planned evidence linked to objectives. |
| \`alignment.assessment.help\` | This records evidence planned by the teacher; it does not grade learners or claim mastery. | Critical distinction: planned evidence is not a learner grade or mastery claim. |
| \`alignment.assessment.placeholder\` | One item per line: Evidence title \| evidence type \| objective numbers / Explain which is larger \| oral explanation \| 1,2 / Exit ticket \| written response \| 2 | Preserve pipe delimiters. |
| \`alignment.notAssessed.label\` | Objectives intentionally not assessed (optional) | Optional explanation for objectives not assessed in this lesson. |
| \`alignment.notAssessed.help\` | Use this only when you deliberately plan not to assess an objective in this lesson. A clear reason is required. | Preserve teacher intention and reason requirement. |
| \`alignment.notAssessed.placeholder\` | One per line: objective number \| reason / 3 \| This lesson introduces the concept; evidence will be gathered next lesson | Example. |
| \`alignment.variants.label\` | Teacher-designed lesson variants (optional) | Variants are authored and selected by the teacher. |
| \`alignment.variants.help\` | Create flexible lesson options, not learner labels or fixed ability groups. Leave objective numbers blank when a variant is not linked to a structured objective. You decide whether and how to use each option. | Preserve flexibility and teacher decision-making. |
| \`alignment.variants.placeholder\` | One variant per line: label \| activity \| objective numbers (optional) \| teacher note (optional) / Additional guidance \| Use worked examples and guided practice \| 1,2 \| Offer prompts and extra time / Extension \| Create a new problem and compare methods \| 2 \| Invite independent explanation | Preserve four-column pipe-separated format and line examples. |
| \`alignment.notes.label\` | Alignment review notes (optional) | Optional notes. |
| \`alignment.notes.placeholder\` | For example: Objective 3 is intentionally not assessed in this lesson because... | Sentence starter. |

## E. Dynamic status, storage, backup, and confirmation messages

These strings are assembled by the page script. If implemented in a future catalogue, use named placeholders rather than concatenating translated fragments.

| Suggested key | English source / pattern | Required placeholder or context |
|---|---|---|
| \`storage.read.failed\` | Browser storage could not be read ({errorName}). Existing saved data could not be verified, so saving, importing and deleting are paused. Restore browser storage access and reload. A recovery export is unavailable until the browser allows saved data to be read. | \`{errorName}\` is the browser error name; do not translate the placeholder. |
| \`storage.data.invalid\` | Saved lesson data could not be safely loaded: {errorMessage}. Your original browser data has been preserved. Export a copy before taking recovery action; saving, importing and deleting are paused to prevent overwriting it. | \`{errorMessage}\` is a validated error message. |
| \`storage.write.failed\` | Your changes could not be saved in this browser ({errorName}). The previously saved plans are unchanged. Export a backup, free browser storage if possible, and retry. | \`{errorName}\` is the browser error name. |
| \`confirm.deletePlan\` | Delete this lesson plan from this browser? Export a backup first if you may need it. | Confirmation before deleting one plan. |
| \`confirm.mergeBackup\` | Merge {count} validated lesson plans with plans already saved in this browser? | \`{count}\` is the number of validated imported plans. |
| \`backup.merge.success\` | Backup merged successfully. | Success alert after merge. |
| \`plans.count\` | {count} saved | Dynamic saved-plan count; pluralization rules may be needed. |
| \`plans.item.untitled\` | Untitled plan | Fallback title when a saved plan has no title. |

## F. Validation feedback: current diagnostic output

The objective-alignment and differentiation validators currently throw technical messages containing internal field paths, indexes, IDs, and schema terms. These messages may surface in the form's alignment error area or during backup import. They should not be translated verbatim as final user-facing copy.

Before a locale catalogue is wired to these validators, add a mapping layer from stable error codes to concise, actionable messages. The mapping should identify the field or row in teacher-friendly language, avoid exposing internal object paths, and preserve the original data when validation fails.

Current diagnostic message families to map:

- Required value missing: \`{field} is required.\`
- Wrong value type: \`{field} must be text.\`, \`{field} must be an array.\`, or \`{field} must be a plain object.\`
- Text length exceeded: \`{field} exceeds {limit} characters.\`
- Collection length exceeded: \`{collection} exceeds the limit of {limit}.\`
- Unsupported schema fields or version.
- Duplicate objective, activity, assessment, variant, or link identifiers.
- Activity or assessment references an unknown objective.
- An objective is marked not assessed while assessment evidence is already linked to it.
- Missing reason for an intentionally unassessed objective.
- Differentiation variant has no teacher-authored entry, too many entries, duplicate objective links, or references an unknown objective.

The validator's literal field-path messages are not stable translation keys. Prefer stable error codes such as \`validation.required\`, \`validation.invalidType\`, \`validation.tooLong\`, \`validation.duplicateLink\`, \`validation.unknownObjective\`, and \`validation.conflictingAssessment\`, with named parameters supplied separately.

## G. Inventory completeness checklist

This is a first-pass inventory of the current single-page MVP, not a guarantee that every future page or workflow is covered.

- [x] Browser title, brand, headings, prototype/privacy notice, footer.
- [x] Main actions, plan actions, and status labels.
- [x] Lesson fields, labels, placeholders, and helper text.
- [x] Objective alignment, assessment evidence, and teacher-designed variant guidance.
- [x] Storage recovery and write-failure messages.
- [x] Backup merge/delete confirmations and success message.
- [x] Dynamic plan count and untitled-plan fallback.
- [x] Validator diagnostic families identified for a future friendly error-code layer.
- [ ] Review against a live browser screen-reader pass and all error states.
- [ ] Review any strings added after the source snapshot.
- [ ] Human translation, independent review, and teacher validation for each target locale.
- [ ] Catalogue integration and locale-selector approval after all reviews.

## Review record

Record each review with reviewer role, locale, date, source commit, and decisions. Do not record student personal information here.

| Locale | Translation status | Language review | Teacher/context review | Approval |
|---|---|---|---|---|
| English (\`en\`) | Source inventory only | Pending | Pending | Not approved as a catalogue |
| Afaan Oromoo (\`om\`) | Not translated | Pending | Pending | Not approved |
| Amharic (\`am\`) | Not translated | Pending | Pending | Not approved |
| Tigrigna (\`ti\`) | Not translated | Pending | Pending | Not approved |


## H. Additional runtime validation and alignment messages

These user-facing strings are emitted by the page script and were added after checking the full source lines, not just static HTML labels.

| Suggested key | English source / pattern | Context / required parameters |
|---|---|---|
| \`timeAllocation.format.invalid\` | Use one activity per line in the format Activity: minutes (for example, Opening: 5). | Invalid activity time format. Preserve the colon separator and example meaning. |
| \`timeAllocation.total.mismatch\` | Activity time totals {activityMinutes} minutes; lesson duration is {lessonMinutes} minutes. | \`{activityMinutes}\` and \`{lessonMinutes}\` are numeric values. |
| \`alignment.objectives.required\` | Add learning objectives before linking activities or assessment evidence. | Shown when links are entered without objectives. |
| \`alignment.activity.line.invalid\` | Activity line {lineNumber} needs a title and objective numbers. | \`{lineNumber}\` is one-based. |
| \`alignment.activity.reference.invalid\` | Activity line {lineNumber} has an invalid objective reference. | \`{lineNumber}\` is one-based. |
| \`alignment.assessment.line.invalid\` | Assessment line {lineNumber} needs a title, evidence type and objective numbers. | \`{lineNumber}\` is one-based. |
| \`alignment.assessment.reference.invalid\` | Assessment line {lineNumber} has an invalid objective reference. | \`{lineNumber}\` is one-based. |
| \`alignment.notAssessed.line.invalid\` | Not-assessed line {lineNumber} needs an objective number and a reason. | \`{lineNumber}\` is one-based. |
| \`alignment.notAssessed.reference.invalid\` | Not-assessed line {lineNumber} has an invalid objective reference. | \`{lineNumber}\` is one-based. |
| \`alignment.objective.conflict\` | Objective {objectiveNumber} cannot be both assessed and marked intentionally not assessed. | \`{objectiveNumber}\` is the displayed one-based objective number. |
| \`alignment.objective.activityMissing\` | Objective {objectiveNumber} has no linked activity yet. | \`{objectiveNumber}\` is the displayed one-based objective number. |
| \`alignment.objective.assessmentMissing\` | Objective {objectiveNumber} has no assessment evidence linked yet; add a reason if intentionally not assessed. | \`{objectiveNumber}\` is the displayed one-based objective number. |
| \`alignment.summary.clear\` | No alignment gaps detected in the structured entries. Teacher review is still required. | Do not imply that automated checks replace teacher review. |
| \`alignment.objective.unknown\` | Objective reference {objectiveNumber} is not in the objective list. | Thrown during form parsing. |
| \`alignment.activity.format.invalid\` | Activity line {lineNumber} must be: Activity title \| objective numbers (for example: Group discussion \| 1,2). | Preserve pipe delimiter and example structure. |
| \`alignment.assessment.format.invalid\` | Assessment line {lineNumber} must be: Evidence title \| evidence type \| objective numbers. | Preserve pipe delimiter and three-part structure. |
| \`alignment.notAssessed.format.invalid\` | Not-assessed line {lineNumber} must be: objective number \| reason. | Preserve pipe delimiter and two-part structure. |
| \`differentiation.variant.format.invalid\` | Differentiation line {lineNumber} must be: label \| activity \| objective numbers (optional) \| teacher note (optional). | Preserve optional columns and pipe delimiter. |
| \`differentiation.reference.invalid\` | Differentiation line {lineNumber} has an invalid objective reference. | \`{lineNumber}\` is one-based. |

### Backup import validation messages

| Suggested key | English source / pattern | Context / required parameters |
|---|---|---|
| \`backup.import.invalidArray\` | Backup must contain an array of no more than 500 lesson plans. | File-level validation. |
| \`backup.import.invalidPlan\` | Invalid lesson plan at item {itemNumber}. | \`{itemNumber}\` is one-based. |
| \`backup.import.unsupportedFields\` | Unsupported fields in lesson plan {itemNumber}. | \`{itemNumber}\` is one-based; do not expose raw property names to users. |
| \`backup.import.field.invalid\` | Invalid or oversized {fieldLabel} field in lesson plan {itemNumber}. | Prefer a friendly field label, not an internal property key. |
| \`backup.import.requiredFields\` | Each imported plan needs a title and learning objectives. | Required title and objectives. |
| \`backup.import.duration.invalid\` | Lesson duration must be between 1 and 600 minutes. | Numeric range is part of validation. |
| \`backup.import.timeAllocation.invalid\` | Invalid activity time allocation in lesson plan {itemNumber}: {reason}. | \`{reason}\` comes from the time-allocation validation messages. |
| \`backup.import.status.invalid\` | Invalid lesson-plan status. | Status must match one of the supported values. |
| \`backup.import.id.invalid\` | Invalid lesson-plan ID. | Technical detail; map to a friendly recovery message. |
| \`backup.import.duplicateIds\` | Duplicate lesson-plan IDs are not allowed. | Explain that duplicate records cannot be merged safely. |
| \`backup.import.date.invalid\` | Invalid lesson-plan update date. | Technical detail; map to a friendly recovery message. |
| \`backup.import.alignment.invalid\` | Invalid objective alignment in lesson plan {itemNumber}: {reason}. | \`{reason}\` is validator diagnostic output; map it before display. |
| \`backup.import.differentiation.invalid\` | Invalid differentiation in lesson plan {itemNumber}: {reason}. | \`{reason}\` is validator diagnostic output; map it before display. |
| \`backup.import.paused\` | Import is paused because existing saved data could not be validated. Export the original data before recovery. | Preserve data-protection warning. |
| \`backup.import.fileTooLarge\` | Backup file exceeds the 5 MB limit. | File-size limit. |
| \`backup.import.failed\` | Could not import backup. No saved plans were changed. | Fallback only; keep the data-preservation assurance accurate. |

The source currently uses \`{lineNumber}\`, \`{objectiveNumber}\`, \`{itemNumber}\`, and other placeholders conceptually in this inventory; these are proposed catalogue parameters, not yet implemented runtime tokens. Keep their names and numeric meaning stable if adopted.
