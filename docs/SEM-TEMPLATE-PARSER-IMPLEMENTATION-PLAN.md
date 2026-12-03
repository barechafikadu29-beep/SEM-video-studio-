# SEM Template Parser Implementation Plan

**Version:** 0.1  
**Status:** Proposed implementation plan; no new file parsers released  
**Branch:** `sem-development`  
**Related design:** [SEM Template Import Technical Design](SEM-TEMPLATE-IMPORT-TECHNICAL-DESIGN.md)

## 1. Purpose and non-negotiable behavior

Teachers and schools must be able to bring a lesson-plan format they are authorized to use. SEM must map the document into a teacher-correctable structure, preserve the original source, and generate a form only after the teacher confirms the mapping. A parser must never silently invent missing sections or replace the school's required format.

This plan sequences parser work into independently testable adapters. A file extension appearing in the roadmap is not a claim of current support.

## 2. Recommended architecture

Use a small, explicit pipeline:

1. **Browser intake:** collect the file and consent/permission confirmation; show supported formats and size limits before selection.
2. **Intake API (future backend):** authenticate the user, verify extension + declared MIME + file signature, enforce byte/page/archive limits, calculate a checksum, and store the original in a private bucket.
3. **Quarantine and inspection:** mark the file pending; scan it where a maintained scanning service is available; reject encrypted, malformed, suspicious or over-limit inputs. Do not make a pending file available to other users.
4. **Isolated parser worker:** accept a file ID and parser version, read only the quarantined object, parse without network access, macros, scripts or formula evaluation, and return a versioned normalized document model plus warnings.
5. **Human correction UI:** render extracted text as text (not trusted HTML), show source locations and confidence, and let the teacher correct the proposed structure.
6. **Versioned template service:** save only the teacher-confirmed structure as an immutable template version. Keep source file, normalized template, and lesson-plan answers as separate records.
7. **Dynamic planner and export adapters:** render confirmed fields; save/reopen values; export only through a separately tested adapter with an explicit preview.

The current static prototype has no authenticated intake API, private file storage, parser worker, malware scanning, or cloud template service. Do not bolt file parsing onto the page through an unpinned third-party CDN. Do not add a new backend or database migration until the service boundary, access rules and retention behavior are reviewed.

## 3. Format-by-format implementation decisions

| Adapter | Extraction contract | Main risks and controls | Release gate |
|---|---|---|---|
| DOCX | Extract document paragraphs, heading styles, tables, row/column structure, headers/footers and source paragraph/table coordinates from OOXML | DOCX is a ZIP of XML and relationships. Bound entry count, compressed and expanded size, nesting and parse time; reject path traversal and malformed XML; ignore external relationships and embedded active content; never run macros | Fixtures for headings, nested tables, merged cells, headers/footers, non-Latin text, malformed archives and spoofed extensions; verify ordering and source references |
| XLSX | Extract workbook/sheet names, cell values, cell types, merged ranges, tables and row/column coordinates | XLSX is a ZIP/XML container. Never evaluate formulas or external links; preserve formula text as inert metadata if needed; cap sheets, cells, styles and archive expansion; reject malformed relationships and macros | Fixtures for multiple sheets, merged cells, hidden rows/columns, dates, formulas, shared strings, non-Latin text and malformed archives |
| Text PDF | Extract text blocks, reading order, page number and bounding boxes where available | PDFs can contain malformed objects, huge page trees, embedded files and deceptive links. Use parser isolation, page/time/memory limits; do not execute actions or follow links | Fixtures with columns, tables, rotated pages, headers/footers, mixed scripts and scanned pages; compare extracted order to reviewed expected output |
| Scanned PDF / image OCR | Return recognized text, page/image coordinates, language/model version and confidence per block | OCR can misread names, numbers, scripts and table boundaries. Never auto-confirm low-confidence fields; do not send school documents to a third-party OCR service without explicit disclosure and consent | Human-reviewed fixtures for Afaan Oromoo, Amharic, Tigrigna and English; measure character/word and field-boundary accuracy; require correction workflow |
| ODT | Extract OpenDocument text, styles and tables from the package | ZIP/XML risks similar to DOCX; reject active/external content and enforce resource limits | Headings, tables, styles, non-Latin scripts and malformed-package tests |
| PPTX | Extract slide order, text boxes, tables and coordinates as source blocks | A slide deck is not necessarily a lesson-plan form; do not infer slides are sections without teacher confirmation; package and relationship risks | Multi-slide, grouped text, tables, speaker-note exclusion and non-Latin script fixtures |

### Dependency policy

- Select libraries only after a short maintenance, license, security-advisory, bundle-size and language-coverage review.
- Pin exact versions and commit the lockfile; avoid runtime CDN imports.
- Keep parsers behind adapters so one library can be replaced without changing the normalized model.
- Run dependency and static security checks in CI. Update dependencies through reviewed, tested changes.
- Do not claim a library is safe merely because it is popular or widely used.

## 4. Normalized parser response contract

Every adapter should return a JSON-compatible object with a stable schema version. Illustrative shape:

```json
{
  "schemaVersion": 1,
  "source": {
    "format": "docx",
    "checksum": "sha256:...",
    "parser": "docx-adapter",
    "parserVersion": "0.1.0"
  },
  "document": {
    "title": null,
    "languageHints": [],
    "pages": []
  },
  "blocks": [
    {
      "id": "block-001",
      "kind": "heading",
      "text": "Learning objectives",
      "order": 1,
      "location": { "page": 1, "paragraph": 4 },
      "confidence": 1.0,
      "warnings": []
    }
  ],
  "warnings": [],
  "limits": {
    "truncated": false
  }
}
```

The parser returns suggestions and source references, not trusted HTML or executable code. Confidence is an estimate tied to a parser/model version, not a guarantee of correctness. Preserve unknown blocks so the correction UI can display them rather than discard them.

## 5. Intake and isolation requirements

Before accepting a file in a future cloud implementation:

- Authenticate the actor and authorize the target personal or organization workspace.
- Enforce a configurable maximum byte size and format-specific limits.
- Verify actual file signature; do not trust the filename or browser MIME type alone.
- For ZIP-based office formats, cap compressed size, total expanded size, entry count, per-entry size and compression ratio.
- Reject path traversal, duplicate or suspicious package paths, malformed XML, encrypted packages and unsupported macro-enabled formats.
- Parse in a short-lived worker/container with CPU, memory, file and wall-clock limits; disable outbound network access.
- Do not execute embedded scripts, macros, formulas, external links, OLE objects or PDF actions.
- Keep quarantined files private; use short-lived signed URLs only after authorization.
- Record checksum, scan state, parser version and safe error code. Avoid logging file contents or student information.
- Define deletion and retention behavior before enabling uploads. Deleting a template should address its source file, derived data, backups and audit-retention policy.

## 6. OCR and multilingual quality

OCR must be an optional adapter, not a silent fallback that pretends scanned pages were parsed as text. The correction screen should show the page image beside extracted blocks and allow text, table and field-boundary correction.

The first evaluation set should include permission-cleared samples in Afaan Oromoo, Amharic, Tigrigna and English, with printed and low-quality scans, mixed-language pages, tables, handwriting only if handwriting is explicitly in scope, and common fonts. Record the OCR engine/model version, language configuration and confidence. Report measured results by language and document type. If a language is not supported adequately, say so and provide manual correction rather than silently substituting another language.

No external OCR provider may receive uploaded school documents until data location, retention, training use, access controls, cost and explicit consent have been reviewed.

## 7. Test strategy and CI gates

For each adapter, keep small, synthetic or permission-cleared fixtures in the repository. Never commit confidential school forms or identifiable learner records.

Required test groups:

- **Correctness:** expected section order, labels, table structure, source locations and multilingual text.
- **Robustness:** malformed, truncated, encrypted, password-protected and unsupported files.
- **Resource safety:** oversized input, ZIP expansion bombs, excessive entries/cells/pages, parser timeout and memory exhaustion.
- **Security:** MIME/extension mismatch, path traversal, external relationships, formula and macro inertness, embedded links, stored-XSS payloads rendered as text.
- **Workflow:** teacher corrections, required-field changes, repeating rows, save/reopen, template version pinning and non-destructive updates.
- **Authorization:** cross-user and cross-organization access denial, private storage, signed URL expiry and audit events.
- **Export:** value preservation, preview, layout-difference disclosure and accessible print fallback.

CI should run unit tests for each adapter, schema validation, static checks, dependency checks and a small non-sensitive fixture suite. Fuzzing and larger malicious-file tests should run in a dedicated isolated job. A parser is not released until its acceptance suite passes and a human reviews representative outputs.

## 8. Delivery sequence and decision gates

1. **Foundation:** freeze normalized schema, error taxonomy, file limits, ownership model and parser worker contract. No new format support yet.
2. **DOCX adapter:** implement and test DOCX extraction behind the worker contract; keep XLSX/PDF disabled.
3. **XLSX adapter:** add workbook extraction with formulas inert and spreadsheet-specific resource limits.
4. **Text PDF adapter:** add text/layout extraction with page references.
5. **OCR pilot:** evaluate multilingual OCR on permission-cleared fixtures; decide provider/self-hosting only after privacy and quality review.
6. **ODT/PPTX:** add only when user demand and test fixtures justify the maintenance cost.
7. **Export adapters:** treat original-layout export as separate work; extraction support does not imply round-trip fidelity.

Each step requires a documented go/no-go review covering correctness, security, accessibility, performance, operating cost and rollback. A failed parser can be disabled independently without breaking TXT/Markdown/CSV or existing lesson plans.

## 9. Current status — do not overstate

- The existing browser prototype supports TXT, Markdown and CSV only, using heuristic structure detection.
- DOCX, XLSX/XLS, PDF, OCR, ODT and PPTX are **planned, not implemented**.
- The prototype stores confirmed structure and plans in the current browser's local storage; it does not upload source files to a server.
- This document is an implementation plan, not an executable parser, security audit, cloud architecture deployment or production readiness approval.
