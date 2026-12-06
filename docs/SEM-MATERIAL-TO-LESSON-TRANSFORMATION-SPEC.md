# SEM Material-to-Lesson Transformation — Product and Technical Specification

**Status:** Proposed design; not implemented.  
**Target:** Teacher Workspace, as a teacher-controlled workflow.  
**Safety boundary:** This specification does not authorize AI-provider connections, external uploads, cloud storage, publication, or production changes.

## 1. Purpose

Help a teacher turn material they are authorized to use (textbook excerpts, notes, curriculum documents, worksheets, or teacher-written content) into a structured, editable teaching package. The system must preserve the source, distinguish extracted facts from generated suggestions, and leave all pedagogical decisions with the teacher.

This is a preparation workflow—not an automatic lesson generator that claims curriculum accuracy, and not a replacement for teacher judgment.

## 2. Teacher workflow

1. **Choose source** — paste text or select a supported local file. Show supported formats and size limits before import. Do not upload anything in the prototype.
2. **Describe context** — curriculum/country, grade, subject, topic, lesson duration, learner context (non-identifying), available resources, and teacher-selected approach.
3. **Record languages independently** — source language, intended lesson language(s), and optional language per output section. Selecting a language is metadata only; never imply that translation has occurred.
4. **Choose outputs** — lesson outline, learner-friendly explanation, vocabulary list, worked examples, formative questions, differentiated activities, visual/animation brief, narration script, or storyboard.
5. **Prepare a draft** — initially use a deterministic local template to organize teacher-provided text and context. AI-assisted transformation may be added later behind an explicit opt-in, clear provider/data disclosure, and teacher confirmation.
6. **Review side by side** — show original source and each proposed output together. Mark every output as *source excerpt*, *teacher-authored*, or *system suggestion*. Provide edit, accept, reject, and regenerate controls where generation exists.
7. **Save/export** — save locally as a draft; export a portable package. No sharing or publishing in the MVP.

## 3. Proposed output structure

A transformation package should contain:

- **Source record:** title, source type, source language, author/publisher if supplied, page/section reference if supplied, rights/permission confirmation, and a content fingerprint for local change detection.
- **Teaching context:** curriculum, grade, subject, topic, duration, learner needs, available resources, and teacher's chosen approach.
- **Learning design:** objectives, prerequisite knowledge, key concepts, vocabulary, misconceptions to check, lesson phases, learner activities, and formative assessment.
- **Differentiation:** optional support, core, and extension pathways; language scaffolds; accessibility adaptations; low-resource alternatives.
- **Media briefs:** visual explanation, diagram/animation sequence, narration, story/drama, or short-video storyboard. These are briefs/scripts, not rendered media.
- **Provenance:** source passages used, output origin, language metadata, teacher edits, review status, and timestamps.

Each section should be independently editable and carry contentLanguage, origin, and reviewStatus metadata. Legacy records without these fields must remain readable.

## 4. Data and privacy rules

- Never request student names, IDs, contact details, grades tied to named learners, or other identifying student data for this workflow.
- Warn users not to paste confidential school records or restricted material.
- Keep the first prototype local-only. Do not add cloud sync, analytics, external AI calls, or third-party file uploads.
- Treat imported documents and text as untrusted data. Render text safely; do not execute embedded HTML, scripts, macros, or links.
- Bound file size, extracted text length, number of sections, and backup size. Reject malformed imports before mutating saved work.
- Preserve source text separately from generated/edited output. Never silently overwrite the source.
- Copyright: require the teacher to confirm they have permission to use the material; support short excerpts and citations/references. Do not promise that transformation makes copyrighted content free to redistribute.
- Any future AI feature must disclose the provider, data sent, retention/processing implications, costs (if any), and opt-in status before transmission.

## 5. Multilingual behavior

- Store source language separately from intended lesson language.
- Allow mixed-language sections (for example, explanation in Afaan Oromoo with key terms in English and Amharic).
- Do not silently translate, transliterate, normalize spelling, or replace the original.
- If translation is later introduced, retain the source alongside the translation, identify the translation engine/version, label it as machine-generated, and require teacher review before classroom use or publication.
- Preserve Unicode text exactly through save, reload, backup, and export. Test Afaan Oromoo, Amharic, Tigrigna, and mixed-script content.

## 6. Suggested implementation sequence

**Phase A — Local source workspace**
- Paste text first; add safe local TXT/Markdown import only after file validation tests.
- Capture source metadata and teacher context.
- Save source and draft package separately in local browser storage.
- Add JSON export/import with schema validation and backward compatibility.

**Phase B — Structured lesson builder**
- Add editable output sections and per-section language/origin/review metadata.
- Generate a blank/template-based outline from teacher inputs without claiming AI generation.
- Add preview, print, and export.

**Phase C — Media brief builder**
- Convert teacher-reviewed lesson sections into editable storyboard, narration, diagram, and animation briefs.
- Keep each brief traceable to the lesson section and source reference.

**Phase D — Optional AI assistance**
- Only after a provider and data-handling design are reviewed.
- Explicit opt-in per transformation; no background submission.
- Display source, prompt/context sent, provider/model, output, and limitations.
- Require teacher review; no automatic publishing.

## 7. Acceptance criteria

1. A teacher can create a package from pasted source text without a network request.
2. Original source remains unchanged when outputs are edited.
3. Source language, lesson language, and section language are stored independently.
4. Mixed Afaan Oromoo, Amharic, English, and Tigrigna Unicode survives save/reload/export/import.
5. Every output section identifies whether it is source, teacher-authored, or a system suggestion.
6. Teacher can edit, reject, and mark sections reviewed; nothing is published automatically.
7. Malformed, oversized, or unsafe imports are rejected without changing existing local data.
8. Older saved plans continue to open when new optional metadata is absent.
9. Browser tests cover mobile layout, keyboard access, safe text rendering, persistence, backup validation, and no-network behavior.
10. The UI accurately states that local template organization is not AI generation or translation.

## 8. Explicit non-goals for the first release

- No student information system or named learner records.
- No automated grading or high-stakes assessment decisions.
- No curriculum-compliance guarantee.
- No automatic translation or claims of language equivalence.
- No AI-provider calls, paid APIs, cloud sync, school sharing, or social publishing.
- No automatic media rendering; storyboard and media briefs remain editable text until a separately reviewed media pipeline exists.

## 9. Release gate

The feature remains experimental until the local workflow, import validation, accessibility, multilingual round-trip, and backup/restore tests pass. Any later external processing, account-based sharing, production database integration, or publication requires separate security review and explicit authorization.