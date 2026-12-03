# SEM Bring-Your-Own Lesson-Plan Format — Technical Design

**Version:** 0.1  
**Status:** Approved design; implementation not yet released  
**Target branch:** `sem-development`

## Product rule

A teacher or school may bring a lesson-plan format they are authorized to use. SEM adapts to that format; it must not silently replace the school's official structure with a generic SEM form. The teacher confirms the extracted structure before it becomes a reusable template.

## User journey

1. **Choose a source file.** Upload a template or a blank completed-example-free form. Explain that users must have permission to use it. Keep the original file unchanged.
2. **Identify the file safely.** Check extension, MIME type and file signature where possible. Reject encrypted, password-protected, malformed, oversized or unsupported files with a useful message. Never execute macros, scripts, formulas or embedded active content.
3. **Extract structure in an isolated parser.** Return a normalized document model, not executable HTML:
   - document title, language hint, page size/orientation when available;
   - ordered sections and headings;
   - field labels, help text, field types and required/optional hints;
   - tables, columns, repeating rows and checkboxes;
   - header/footer and school identity/logo references where technically available;
   - extraction confidence and source locations (page, paragraph, sheet, cell or slide).
4. **Show a correction screen.** Display the original alongside the proposed structure. Teachers can rename, reorder, add, remove and retype fields, mark required fields, and correct OCR mistakes. Low-confidence items must be highlighted and confirmed; SEM must not guess silently.
5. **Create a dynamic form.** Render only the confirmed structure. Preserve section order, wording, language, required fields and repeating tables. Optional SEM support sections (e.g. differentiation or reflection) may be offered separately and must never be inserted into an official template without consent.
6. **Plan and save.** Save the plan with the template ID and immutable template-version ID. Editing a template later must not silently rewrite existing plans.
7. **Export.** Prefer filling the original document structure. If exact layout reproduction is not supported, offer a clearly labelled equivalent DOCX/PDF or accessible print view and disclose differences before export.
8. **Manage templates.** Personal templates are private to their owner. Organization templates are accessible only to authorized members. Sharing requires an explicit action and appropriate role.

## Canonical template model

Use a versioned JSON schema. Example (illustrative, not a live database schema):

```json
{
  "schemaVersion": 1,
  "template": {
    "id": "template-id",
    "ownerType": "user",
    "ownerId": "authenticated-user-id",
    "name": "School lesson plan",
    "sourceFormat": "docx",
    "sourceFileId": "private-file-id",
    "version": 1,
    "language": "en",
    "layoutMode": "adaptive"
  },
  "sections": [
    {
      "id": "section-objectives",
      "label": "Learning objectives",
      "order": 1,
      "required": true,
      "fields": [
        {
          "id": "field-objectives",
          "label": "At the end of the lesson learners will...",
          "type": "long_text",
          "required": true
        }
      ]
    }
  ],
  "extraction": {
    "method": "docx-parser",
    "confidence": 0.94,
    "warnings": []
  }
}
```

Supported field types should include short text, long text, number, date, time, single choice, multiple choice, checkbox, rich text, table/repeating group, attachment and teacher signature/approval marker. Unknown structures remain visible as source blocks until a user maps them.

## Parser adapter strategy and release gates

Do not claim universal upload support. Release each parser only after representative fixtures and security tests pass.

| Format | Extraction strategy | Initial release gate |
|---|---|---|
| TXT, Markdown | UTF-8 text parser; headings and lists become sections | First |
| CSV | Delimited-text parser; preserve rows, columns and headers | First |
| DOCX | Isolated OOXML parser; extract paragraphs, tables, styles and relationships | Next |
| XLSX/XLS | Isolated spreadsheet parser; extract sheets, cells, merged cells and tables; never evaluate formulas | Next |
| Text-based PDF | PDF text/layout extraction with page references | Next |
| Scanned PDF, PNG, JPG/JPEG | OCR with page/image coordinates and confidence; human correction required | Later |
| ODT | OpenDocument XML parser | Later |
| PPTX | Slide and table extraction; treat slides as source structure, not automatically as lesson sections | Later |

Encrypted/password-protected and macro-enabled content must not be opened by executing active content. Parser dependencies must be pinned, maintained and reviewed. Parsing should happen in a constrained worker/service with resource limits, timeouts and no unnecessary network access.

## Storage and security

- Store originals in a private object-storage bucket; do not place binary files in localStorage or public URLs.
- Store extracted structure and version metadata separately from lesson-plan answers.
- Enforce per-user and per-organization authorization at the storage and database layers; use RLS for database rows and short-lived signed URLs for authorized file access.
- Validate actual file type, size, archive expansion limits and parser output. Protect against ZIP bombs, malformed XML, path traversal, malicious links and stored XSS.
- Render extracted labels as text, never as trusted HTML. Sanitize any supported rich-text representation.
- Do not execute macros, scripts, formulas, links or embedded objects.
- Keep templates private by default. Record upload, parse, correction, version, share, export and delete events in an audit trail.
- Do not train models on uploaded templates or lesson content by default. Any future optional processing must be disclosed and governed by explicit consent and retention controls.
- Avoid identifiable student data in templates and lesson content unless a separately reviewed school-data protection design is in place.

## Data model direction

Before cloud implementation, design dedicated entities rather than overloading the media content-plan tables:
- `sem_templates`: owner, visibility, title, source format, active version and timestamps.
- `sem_template_versions`: immutable normalized structure, source file reference, parser version, confidence and change history.
- `sem_template_files`: private object-storage metadata, checksum, MIME type, size and scan status.
- `sem_lesson_plans`: owner, organization (nullable), template/version reference, title, status and timestamps.
- `sem_lesson_plan_values`: plan ID, field ID, typed value / structured JSON value.
- `sem_template_audit_events`: actor, action, target, timestamp and safe metadata.

Every table containing user or organization content requires explicit ownership/tenant rules and RLS policies. Organization membership and role checks must be enforced server-side, not only hidden in the UI. Migrations and policies must be reviewed and tested before application.

## Export modes

- **Original-layout mode:** fill the source document while preserving page geometry, branding, tables, headers/footers, fonts and page breaks as closely as the selected parser/exporter permits.
- **Adaptive mode:** provide a phone/tablet/desktop-friendly form while preserving the confirmed field names, sequence and meaning.
- **Equivalent export:** when exact reproduction is not available, label the output as an equivalent-format export and show a preview before the user confirms.
- Switching modes must not discard plan values. Keep source template and plan data separate.

## Quality and acceptance tests

For each released parser, maintain a permission-cleared fixture set covering ordinary, complex and malformed documents. Verify:
- file type spoofing, size limits, malformed and encrypted files are handled safely;
- headings, field labels, tables, repeating rows, order and language are extracted correctly;
- uncertain extraction is visible and editable;
- dynamic forms preserve required fields and section order;
- user corrections survive save/reopen;
- a plan remains linked to the exact template version used;
- template updates do not mutate existing plans;
- private templates cannot be accessed by another user or unauthorized organization member;
- export preserves values and discloses layout differences;
- keyboard, screen-reader and mobile workflows are usable;
- deletion, retention, backup and recovery behavior are documented and tested.

## Delivery plan

- **Phase A — Upload and structure preview:** safe file intake, file metadata, first parser adapters, normalized schema, confidence/warnings and editable field-map preview.
- **Phase B — Dynamic planner:** render confirmed structures, save/reopen values and link plans to immutable template versions.
- **Phase C — Export:** original-layout exporters for validated formats, equivalent export and print fallback.
- **Phase D — School libraries:** organization ownership, roles, sharing, defaults, audit history and version management.
- **Phase E — Broad format coverage:** OCR, additional office formats, accessibility and parser security hardening.

## Current implementation status

The existing Teacher Assistant page is a fixed-field, browser-local prototype. It does not yet upload, parse or render teacher-provided templates. This design is not evidence of implementation. Do not mark any format supported until its parser, preview, dynamic form, save/reopen and export acceptance tests pass. Cloud storage, database schema and AI/OCR services are not enabled by this document.
