# SEM Template Import Architecture

**Purpose:** Let each teacher or school bring its own lesson-plan format. SEM should understand and adapt to the approved structure rather than force every teacher into one fixed template.

**Status:** Architecture and early prototype. This document distinguishes current support from planned formats; it does not claim every format is implemented.

## Product principles

1. **Teacher-owned structure:** A teacher may use an existing school, district, curriculum or personal lesson-plan format.
2. **Review before use:** SEM proposes a structure; the teacher can rename, add, remove, reorder and configure fields before confirmation.
3. **Format-independent model:** Once approved, the template is represented as a versioned SEM schema. Planning, AI assistance, assessment and exports use that schema rather than repeatedly parsing the original file.
4. **No forced pedagogy:** The template may reflect different subjects, grades, languages, teaching approaches and local requirements.
5. **Original remains authoritative:** Never silently rewrite the user's source file. Keep an immutable source reference only when the user or organization chooses to store it.
6. **Transparent uncertainty:** Unsupported content is shown as a warning or placeholder, never silently invented.

## Import lifecycle

```text
Choose file
  -> Verify extension, signature and size
  -> Select isolated format adapter
  -> Parse under CPU, memory, time and filesystem limits
  -> Produce normalized structure + source locations + warnings
  -> Detect candidate fields and sections
  -> Teacher reviews, edits and confirms
  -> Save a versioned template schema
  -> Generate a planning form for each lesson
  -> Save, export, share or revise under permissions
```

The parser must not execute macros, scripts, formulas, external relationships, embedded objects or remote resources. Imported HTML is never trusted markup. Images and unsupported objects remain inert placeholders until a separately reviewed media/OCR path is approved.

## Format capability matrix

| Format | Current state | Intended adapter |
|---|---|---|
| TXT | Available in Phase A browser prototype | Plain-text headings and labels |
| Markdown | Available in Phase A browser prototype | Heading/list/table structure |
| CSV | Available in Phase A browser prototype; a header-only file can define a reusable template | Header row and tabular fields |
| DOCX | Experimental parser and header/footer pilot; **not enabled in the UI or production worker** | Sandboxed OOXML adapter |
| PDF | Planned | Text/layout extraction; OCR only when explicitly selected |
| XLSX | Planned | Worksheet, cell, table and formula-as-text adapter; never execute formulas |
| PPTX | Planned | Slide/text/table extraction; media placeholders |
| ODT | Planned | Sandboxed OpenDocument adapter |
| HTML | Planned | Strict sanitization and inert structural extraction |
| RTF | Planned | Sandboxed text/structure adapter |
| Scanned images | Planned | Explicit OCR with review of uncertain text |
| Legacy DOC / other formats | Not committed | Evaluate only when a safe, maintainable adapter exists |

A format is not considered supported because a filename extension appears in an input picker. Support requires signature/type verification, parser tests, adversarial fixtures, teacher review, and a documented export strategy.

## Normalized template schema

The format adapters should produce a common model with:

- Template identity: owner, organization, name, language(s), source format, version and timestamps.
- Sections: stable ID, title, order, parent/group, description and optional source location.
- Fields: stable ID, label, type, required/optional, repeatable, default, help text, validation rules and order.
- Structures: paragraphs, lists, tables, nested tables, header/footer content, page breaks and inert image placeholders.
- Provenance: source part/page/sheet/slide, section index and parser confidence where meaningful.
- Warnings: unsupported features, missing labels, ambiguous extraction and content requiring teacher review.

Initial field types: short text, long text, number, date, checkbox, single-select, multi-select, table/repeating group and rubric/scale. Types must be extensible without changing the source document.

For the Phase A browser prototype, each field may also carry optional teacher-authored guidance and an optional example response. These are separate, plain-text hints (up to 300 characters each), not learner answers or instructions that override the teacher's judgment. They are preserved in local template/plan records and JSON backups. Older records without either property remain valid.

The current DOCX normalized model is schema version 1 and has optional section-linked header/footer metadata. The browser-only repeating table field is a local template-builder capability, not yet a DOCX normalized-model structure. A future schema version should formalize nested groups/repeating tables and source table provenance before document adapters depend on them.

## Security and privacy gates

- Verify file signatures; never trust the extension alone.
- Set per-format limits for bytes, expanded bytes, pages/slides/sheets, elements, nesting, cells, images and text.
- Parse in a non-root worker/container with no network, read-only filesystem, minimal capabilities, CPU/memory/PID limits and a parent-enforced timeout.
- Reject archive traversal, duplicate/overlapping ZIP entries, encrypted or unsupported archive features and external relationship targets.
- Reject DTDs and custom entities; enforce XML byte, depth, element, attribute and text ceilings.
- Do not execute Office macros, OLE objects, scripts, hyperlinks, external images or formulas.
- Do not upload user files to a cloud service without explicit notice and consent. Do not store student-identifying data in template analytics.
- Show parser warnings and require teacher confirmation before saving a template.
- Keep audit/version history for organization-shared templates; apply least-privilege access.

## Review and confirmation experience

The teacher must be able to:

1. Preview the source temporarily and see what SEM detected.
2. Correct section titles and field labels.
3. Reorder, group, add or remove sections.
4. Change field types and required status.
5. Confirm how tables, repeated rows, headers, footers and page breaks should behave.
6. See warnings and unsupported content before confirmation.
7. Save a private template or share it with an organization when authorized.
8. Reopen a saved template, compare versions and restore a prior version.

The preview is not a promise of exact page-layout preservation. Exact-layout export is a separate format-specific feature and must be tested independently.

## Current implementation boundary

Implemented and verified in the development branch:

- Browser-only TXT, Markdown and CSV template detection and teacher review prototype, including a header-only CSV template path.
- Teacher-configurable repeatable table fields in the browser prototype: teachers can choose a table answer type, define 2–8 unique column headings, add/remove rows, and save/reopen table values with a lesson plan. Required table fields need at least one non-empty cell before saving. This is a manually configured response table; imported CSV/Markdown source tables are not yet converted automatically into editable repeating groups.
- Confirmed template schemas are restored on page reload from local browser storage; the original source preview is not persisted. The browser prototype retains up to 100 recent lesson plans and does not sync them across devices.
- DOCX ZIP preflight, bounded in-memory part reader, XML guard candidate, section/relationship extraction pilot, header/footer block inspection and normalized-model merge helper.
- DOCX security/format tests and restricted CI container checks.

In progress on the teacher-template feature branch (not yet released):

- Heading-only structural sections: a teacher can add a semantic section heading with an outline level, without creating a response input. Headings cannot be required and are excluded from collected answer values. The type is preserved in template backups and saved-plan structures. Chromium coverage passed on the first feature commit; the parser suite's outdated summary expectation has been corrected and requires a fresh CI confirmation.

Not implemented or enabled:

- DOCX upload in the browser or production worker.
- PDF, XLSX, PPTX, ODT, RTF, HTML and OCR adapters.
- Cloud template storage, school sharing, access control and version history.
- Exact-layout export back to each original format.
- Real-world DOCX fixture validation from representative Word and LibreOffice documents.

**Release rule:** Keep the DOCX upload control disabled until the XML parser is independently reviewed, real non-sensitive fixtures pass, the full worker integration is tested, the review/confirmation experience is connected, and privacy/security approval is recorded.
