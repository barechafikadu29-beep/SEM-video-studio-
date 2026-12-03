# SEM DOCX Parser — Adapter Specification

**Version:** 0.1  
**Status:** Engineering specification; parser not implemented  
**Target branch:** `sem-development`  
**Parent plan:** [Template Parser Implementation Plan](SEM-TEMPLATE-PARSER-IMPLEMENTATION-PLAN.md)

## 1. Scope

This specification defines the first office-document adapter for teacher-provided lesson-plan templates in Microsoft Word `.docx` format.

The first release is **structure extraction and correction**, not perfect Word rendering or round-trip editing. The parser must preserve the source document and return an ordered, editable representation with source references. It must not infer that every paragraph is a form field.

Out of scope for this adapter:
- legacy binary `.doc` files;
- macro-enabled `.docm` files;
- encrypted/password-protected files;
- embedded object execution or extraction;
- exact page-layout reproduction;
- writing answers back into the original DOCX;
- automatic translation or OCR of embedded images.

## 2. Input contract

The future parser worker receives a server-issued file reference, not an arbitrary public URL.

Required preconditions before parsing:
- authenticated user and authorized workspace;
- private quarantine storage;
- verified DOCX package signature and allowed content types;
- file byte limit, archive entry limit and expanded-size limit;
- malware/security scan state accepted according to deployment policy;
- parser worker has no outbound network access;
- fixed CPU, memory, temporary-disk and wall-clock budgets.

Reject with stable error codes:
- `UNSUPPORTED_FORMAT`
- `INVALID_PACKAGE`
- `ENCRYPTED_DOCUMENT`
- `MACRO_CONTENT_NOT_ALLOWED`
- `ARCHIVE_LIMIT_EXCEEDED`
- `MALFORMED_XML`
- `PARSER_TIMEOUT`
- `PARSER_RESOURCE_LIMIT`
- `UNSUPPORTED_FEATURE`

Do not include document text, personal data or internal file paths in error messages or logs.

## 3. Extraction requirements

Extract in document order:
1. document title and core metadata only when present and safe;
2. paragraphs and heading levels/styles;
3. tables, rows, cells and nested table boundaries;
4. lists and checkbox-like symbols as text/semantic hints;
5. headers and footers as separately identified blocks;
6. section/page-break hints where reliably available;
7. hyperlink display text only; do not fetch or follow hyperlink targets;
8. image placeholders/alt text where available, without running embedded content.

Preserve:
- source order;
- paragraph and table indices;
- heading level/style name;
- cell coordinates and row/column grouping;
- text runs and basic emphasis metadata when available;
- original Unicode text without forced transliteration;
- unknown or unsupported blocks as visible placeholders.

Do not:
- evaluate fields or formulas;
- execute macros, scripts, OLE objects, external relationships or links;
- interpret extracted text as HTML;
- automatically convert every blank line or underscore into a required field;
- discard content merely because it is not recognized as a heading or label.

## 4. Normalized output

The adapter returns the shared schema described in the parent plan. DOCX-specific location metadata should use stable document coordinates:

```json
{
  "kind": "table_cell",
  "text": "Learning objective",
  "order": 12,
  "location": {
    "part": "word/document.xml",
    "paragraphIndex": null,
    "tableIndex": 0,
    "rowIndex": 1,
    "cellIndex": 0
  },
  "style": {
    "paragraphStyle": null,
    "headingLevel": null,
    "bold": false,
    "italic": false
  },
  "confidence": 1.0,
  "warnings": []
}
```

The example is illustrative. Do not expose raw OOXML fragments to the browser. Parser output must be validated against the normalized schema before storage or rendering.

## 5. Parser library selection gate

No library is selected by this specification. Before adding a dependency, compare candidate maintained DOCX/OOXML parsers against:
- license compatibility;
- recent maintenance and security-advisory history;
- support for paragraphs, tables, nested tables, headers and footers;
- fidelity for Afaan Oromoo, Amharic, Tigrigna and other Unicode text;
- archive/XML hardening and resource-limit controls;
- Node/runtime compatibility and dependency tree;
- bundle size only if browser parsing is later considered;
- ability to preserve source coordinates.

Prefer a server-side isolated worker for the first cloud release. Do not load a parser dynamically from a CDN. Pin the selected version, commit a lockfile, record parser version in each extraction, and provide a rollback/disable switch.

## 6. Teacher correction workflow

The correction UI must:
- display the source document preview separately from extracted blocks;
- show each block's location and warnings;
- allow the teacher to create, rename, reorder, remove and retype sections/fields;
- let the teacher combine or split detected blocks;
- preserve table row/column structure where possible;
- mark uncertain or unsupported content for manual review;
- require explicit confirmation before saving a reusable template version.

Never auto-confirm a low-confidence structure. The teacher's confirmed structure, not raw parser output, becomes the template version.

## 7. Required fixture matrix

Use synthetic or permission-cleared DOCX fixtures only. Do not commit real school forms or student records.

| Fixture | Expected behavior |
|---|---|
| Simple headings and paragraphs | Preserve order and heading hierarchy |
| One-column and multi-column tables | Preserve row/cell coordinates |
| Nested tables | Preserve nesting or show a clear unsupported-block warning |
| Repeating lesson-plan rows | Preserve rows; do not flatten silently |
| Headers and footers | Extract separately from body |
| Page and section breaks | Preserve hints where supported |
| Afaan Oromoo, Amharic, Tigrigna and English | Preserve Unicode characters exactly |
| Hyperlinks and external relationships | Keep display text; never fetch target |
| Embedded images | Show safe placeholder/alt text; no active content |
| Malformed XML and truncated ZIP | Reject safely |
| ZIP bomb / excessive entries | Reject before resource exhaustion |
| Encrypted or macro-enabled document | Reject with stable error code |
| Misleading extension / invalid signature | Reject as invalid package |

For each fixture, store a reviewed expected normalized output and test it in CI. Add negative security fixtures in a dedicated isolated test job.

## 8. Acceptance criteria

The DOCX adapter may be marked released only when all are true:
- package verification and resource limits are enforced before parsing;
- no macros, links, formulas, scripts or embedded objects are executed;
- extraction preserves expected order, table structure and Unicode text across the fixture matrix;
- unsupported content remains visible and is not silently discarded;
- output schema validation passes;
- the teacher can correct and confirm the extracted structure;
- confirmed templates save and reopen without losing corrections;
- plans remain pinned to immutable template versions;
- authorization tests prove cross-user and unauthorized-organization access is denied;
- logs and errors do not expose document contents;
- accessibility, mobile usability, performance and rollback are reviewed.

## 9. Current status

No DOCX parser, DOCX dependency, upload API, parser worker, storage bucket or DOCX fixture suite is implemented by this document. The current prototype remains limited to TXT, Markdown and CSV. Keep DOCX disabled until the acceptance criteria above are met.
