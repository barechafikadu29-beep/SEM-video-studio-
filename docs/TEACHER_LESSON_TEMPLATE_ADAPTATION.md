# Teacher-controlled lesson-template adaptation — design and acceptance contract

Status: proposal for an isolated local-browser prototype. This document is not production approval.

## Purpose

Teachers often already use a school, cluster, curriculum or personal lesson-plan format. SEM should help a teacher map that format into the Teacher Assistant without forcing a new teaching method or silently replacing the teacher's structure.

The first implementation slice is deliberately narrow: a teacher supplies a supported, structured template; SEM previews a proposed field mapping; the teacher reviews and explicitly applies it. The existing lesson plan remains unchanged until the teacher confirms.

## Teacher control and data boundaries

1. The teacher chooses whether to use template adaptation. The existing blank planner remains fully usable.
2. The prototype processes template content in the current browser only. No upload to a server, cloud sync, AI-provider call, analytics transmission or publishing is included.
3. Do not enter learner names, identifiable learner records, confidential school records, passwords or other sensitive information.
4. Preserve the original template text/JSON in the current session for review. Do not silently rewrite or delete the source.
5. Preview is read-only. Parsing, validation, changing the selected mapping, closing the preview or cancelling must not mutate the form, saved plans, or browser storage.
6. Applying a mapping requires a distinct, explicit teacher action. Applying fills editable form fields only; it does not save the lesson plan. The teacher must use the existing Save lesson plan action.
7. Applying into a non-empty form must require a clear replace/keep decision. The safe default is cancel/no change.
8. Never infer a teaching approach, objective, assessment, differentiation strategy, curriculum alignment or learner outcome that is absent from the source. Unmapped content remains available in the source preview.
9. Keep Content language, Source material language and Interface language independent. Do not translate source text.
10. Do not execute template content as HTML, JavaScript, expressions, URLs, formulas or event handlers. Render all supplied strings as text.

## First supported input contract

The first slice supports only a bounded SEM template JSON object. It is not a general DOCX/PDF/Excel parser.

Expected shape:

```json
{
  "format": "sem-teacher-template",
  "version": 1,
  "title": "School lesson plan",
  "fields": {
    "title": "Fractions",
    "contentLanguage": "English",
    "sourceLanguage": "English",
    "grade": "Grade 5",
    "subject": "Mathematics",
    "topic": "Comparing fractions",
    "duration": 40,
    "objectives": "Compare two fractions",
    "priorKnowledge": "Recognise numerator and denominator",
    "materials": "Fraction strips",
    "teachingApproach": "Teacher demonstration and pair work",
    "activities": "Model; guided practice; pair explanation",
    "assessment": "Exit ticket",
    "reflection": ""
  }
}
```

All fields are optional except the top-level format and version. Unknown keys, unsupported versions, non-object values, duplicate/ambiguous mappings, invalid types, oversized inputs and excessive field counts must be rejected with a useful text error. Limits should be conservative and documented in code/tests before implementation. The original object is not modified.

## Mapping contract

- Explicitly map known source keys to existing planner controls.
- A field may be left unmapped by the teacher; do not guess based only on similar labels.
- Map contentLanguage to the existing lesson content-language control only when its value matches an allowed option.
- Map sourceLanguage independently to the source material language control only when allowed.
- Keep unsupported language labels as visible, unmapped source text; do not coerce them to English.
- Do not map custom template metadata into unrelated planner fields.
- Any source fields that cannot be mapped remain visible in the preview and are not discarded.

## Preview and apply states

1. **Choose source** — select a local JSON file or paste JSON text (implementation may begin with paste-only if browser file handling is not ready).
2. **Validate** — parse and validate in memory; show errors without changing planner state.
3. **Preview mapping** — show source title, each mapped destination, unmapped source values, and any unsupported values.
4. **Review mapping** — teacher can deselect or change a proposed mapping before application.
5. **Confirm apply** — if the planner form contains content, show a replace/keep confirmation. Cancel is the default safe outcome.
6. **Apply to form** — populate only the selected editable controls. Do not save, export, upload or publish.
7. **Save normally** — teacher reviews and uses the existing Save lesson plan button.

## Acceptance tests required before calling the slice complete

### Validation and safety
- Valid version-1 template produces a preview and no storage writes.
- Malformed JSON, wrong format, unsupported version, unknown keys, invalid field types, oversized input and field-count overflow are rejected.
- Rejected input preserves the form values, existing saved plans and raw localStorage bytes.
- Hostile strings containing HTML/script-looking text render literally and never execute.
- A template with unknown language values preserves them in the unmapped preview and does not alter language selectors.
- Unicode Afaan Oromoo, Amharic and Tigrigna source strings survive preview, apply, save, reload and backup round-trip.

### Teacher autonomy
- Preview and mapping edits do not change the planner form.
- Cancel from preview leaves the form and saved plans byte-for-byte unchanged.
- Applying a selected mapping fills only those controls; it does not save automatically.
- Applying to a non-empty form cannot silently overwrite it; cancel leaves every field unchanged.
- Teacher can leave fields unmapped and can edit every applied field before saving.
- No teaching method or assessment is generated when absent from the source.

### Compatibility and recovery
- Existing lesson-plan save/reload, backup export/import, objective alignment, differentiation variants, storage-read recovery and storage-write-failure tests continue to pass.
- If browser storage is unavailable, template preview may still work in memory, but no saved data is claimed to be recovered and no storage write is attempted by adaptation.
- Interface locale remains separate from lesson/source language.

## Non-goals for this first slice

- Arbitrary DOCX, PDF, XLSX, image, scanned-document or handwritten-plan extraction.
- OCR, translation, generative AI, curriculum alignment claims or automatic lesson completion.
- Cloud upload, server-side parsing, Supabase, authentication changes, sync, learner data, deployment or publishing.
- Replacing the existing planner or forcing a single lesson-plan format.

## Delivery sequence

A. Add a pure, bounded template validator and mapping helper with unit tests.
B. Add a browser preview and teacher-editable mapping UI; verify preview/cancel are side-effect free.
C. Add explicit apply-to-form behavior with non-empty-form protection.
D. Add exact-head Chromium tests for Unicode, hostile strings, cancellation, confirmation, localStorage preservation and existing planner regressions.
E. Update the master roadmap only after the exact branch, PR base/head and CI results are verified.

Keep all implementation PRs Draft/open/unmerged. No production deployment or production data changes are authorized by this proposal.
