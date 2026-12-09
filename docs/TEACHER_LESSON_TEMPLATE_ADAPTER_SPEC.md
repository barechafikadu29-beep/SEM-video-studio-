# Teacher-controlled lesson-template adaptation

**Status:** Design and acceptance contract; no parser or upload workflow is enabled by this document.  
**Parent:** Draft PR #74, Teacher Assistant language integration.  
**Boundary:** Local browser prototype, synthetic fixtures only. No cloud upload, production data, learner identifiers, AI service calls, or automatic publishing.

## 1. Purpose

Allow a teacher to bring an existing lesson-plan template into the Teacher Assistant and decide how its sections correspond to SEM lesson fields. SEM adapts to the teacher's planning structure rather than forcing a prescribed method or format.

The adapter is assistive. It must not decide that a template is pedagogically correct, rewrite the teacher's method, grade learners, or silently change a saved plan.

## 2. Teacher-controlled workflow

1. Choose a supported local file. First implementation: UTF-8 TXT, Markdown, CSV, TSV and JSON only. Read it in the browser; make no network request.
2. Inspect before mapping. Show file name, detected format, readable content or structured keys, and parsing warnings. Never execute embedded HTML, scripts, formulas, macros or links.
3. Map explicitly. The teacher maps source sections, columns or keys to SEM fields. Include an unmapped option. Suggestions, if any, must be visibly unconfirmed.
4. Preview. Show each mapped value, target field, truncation warnings, ignored sections and unsupported content. Preserve line breaks and Unicode.
5. Choose an action. Cancel, return to mapping, or explicitly apply to a new draft. Applying to an existing plan is separate, requires a second confirmation, and shows a before/after summary.
6. Review and save. Applying fills the form only; it does not save. The teacher reviews and uses the existing Save lesson plan action.

## 3. Initial mapping contract

Map only to existing fields:

| Source meaning | Existing SEM field |
| --- | --- |
| Plan title | title |
| Content language | language (keep existing storage key) |
| Source material language | sourceLanguage |
| Country / curriculum | curriculum |
| Grade / learner level | grade |
| Subject | subject |
| Topic / unit | topic |
| Duration | duration |
| Learner context | context |
| Learning objectives / success criteria | objectives |
| Prior knowledge / misconceptions | prior |
| Resources / preparation | materials |
| Teaching approach / style | approach |
| Lesson sequence / activities | activities |
| Differentiation / inclusion / support | differentiate |
| Assessment / feedback | assessment |
| After-lesson reflection | reflection |

Do not auto-create structured objective-alignment or teacher-designed variant records from arbitrary text. Leave those for teacher entry in existing structured controls; do not invent objective links or assessment evidence.

A source field may be mapped to one target only. Multiple source sections targeting one field must be rejected or left unmapped; never concatenate silently.

## 4. Data and safety invariants

- Read files with browser-local APIs only. Do not upload, sync, log or send file content to a remote service.
- Enforce a small explicit size limit before reading (initial proposal: 1 MiB).
- Validate extension and MIME as hints, then validate content structure. Never trust file name or MIME alone.
- Parse JSON as data only. Reject malformed JSON, unexpected root shapes, unsupported nesting and unsupported value types. Never evaluate strings.
- Parse CSV/TSV without evaluating formulas. Treat cells as text; values beginning with =, +, - or @ remain inert text.
- Render imported values as text (textContent or form value), never innerHTML.
- Keep source content in transient memory during import. Do not persist the original file or raw source text automatically.
- Preserve Afaan Oromoo, Amharic, Tigrigna and other Unicode exactly. Do not translate or normalize.
- Keep interface locale, lesson content language (language), and source material language (sourceLanguage) separate.
- File selection, parsing, mapping and preview must never write browser storage.
- If storage cannot be read, disable apply-to-existing and all save/import/delete actions according to existing recovery safeguards.
- If storage writes fail, keep current form state and previously saved plans unchanged; show existing write-failure feedback.
- Do not request student names, IDs, identifiable grades or confidential school records.

## 5. Acceptance criteria

### File handling
- Accept valid UTF-8 TXT, Markdown, CSV, TSV and supported JSON fixtures under the size limit.
- Reject unsupported extensions, malformed UTF-8 where detectable, malformed CSV/JSON, invalid JSON roots and oversized files accessibly.
- A misleading extension or MIME type is not trusted.
- Choosing a file never changes the current form or saved plans.

### Mapping and preview
- Every mapping is visible and teacher-confirmed.
- The teacher can leave sections unmapped and change mappings before applying.
- Duplicate target mappings are blocked unless a future reviewed merge behavior is added.
- Preview is read-only and displays exact Unicode and line breaks.
- Unsupported fields, ignored sections and truncation are disclosed before apply.
- No inferred objective IDs, activity links, assessment evidence, differentiation variants or translations are created.

### Apply, cancel and recovery
- Cancel at any stage leaves current form and saved plans unchanged.
- Apply-to-new-draft fills mapped fields but does not save.
- Apply-to-existing requires a second confirmation and preserves plan ID and unrelated fields.
- Failed parsing or invalid mapping leaves form and saved plans unchanged.
- A storage read failure prevents any write attempt.
- A storage write failure preserves the last saved plan and allows retry.
- Reload and existing backup export/import continue to preserve language, sourceLanguage, Unicode lesson text and structured metadata.

### Accessibility
- File selection, mapping, preview, warnings and confirmation are keyboard operable.
- Labels are programmatically associated with controls.
- Parsing and validation feedback is announced through an appropriate live region.
- Focus moves to the preview heading or first actionable error after each stage, without trapping focus.

## 6. Required Chromium test scenarios

Use synthetic fixtures only:

1. Valid TXT/Markdown import with Unicode and line-break preservation.
2. Valid CSV/TSV headers mapped to existing fields.
3. Valid supported JSON object and rejection of malformed or unsupported JSON.
4. Unsupported file type and oversized file rejection.
5. Misleading extension/MIME content rejection.
6. File selection and preview do not mutate form values or localStorage.
7. Mapping changes update preview without applying values.
8. Unmapped sections are ignored safely and reported.
9. Duplicate target mappings are rejected.
10. Cancel leaves current form and saved plan unchanged.
11. Apply-to-new-draft fills mapped fields but does not save.
12. Apply-to-existing requires confirmation and preserves unrelated fields and record ID.
13. Failed parsing or validation leaves current data unchanged.
14. Unicode survives apply, save, reload and backup round-trip.
15. Storage read failure prevents apply/save write attempts.
16. Storage write failure preserves the prior saved record and allows retry.
17. Keyboard-only operation and accessible names/status messages.

## 7. Deliberately deferred

Do not implement in the first increment:

- PDF, DOCX, XLSX, image, scanned-document or handwriting parsing.
- OCR, external converters, macros, formulas, embedded media or executable document content.
- AI-generated mapping, rewriting, translation, lesson recommendations or automatic differentiation.
- Cloud upload, remote processing, account sync, production Supabase or third-party APIs.
- Automatic save, automatic replacement of an existing plan or automatic publication.

Consider broader formats only after reviewing a local-only parser, defining file-size and decompression limits, and adding hostile-file and privacy tests. Any future AI assistance must be optional, display proposals separately, and require teacher approval before applying.

## 8. Implementation sequence

1. Add a pure local parser/normalizer for the supported text, delimited-text and JSON subset, with unit tests.
2. Add staged browser UI: select → inspect → map → preview → apply/cancel.
3. Add real Chromium tests for no-mutation guarantees, storage failures, keyboard accessibility and Unicode.
4. Conduct teacher usability review with synthetic examples in Afaan Oromoo, Amharic, Tigrigna and English.
5. Only then consider broader document formats or optional AI mapping.

**Release gate:** Keep implementation in a Draft, unmerged PR. Do not update production services or deploy. A teacher must remain able to ignore the adapter and use the existing planner exactly as before.
