# SEM DOCX Parser Library Evaluation

**Status:** Controlled DOCX parser pilot — Mammoth 1.13.0 and parse5 8.1.1 are pinned in an isolated runtime; teacher-facing DOCX upload remains disabled  
**Branch:** `sem-development`  
**Decision date:** 2026-12-03

## Decision summary

Use **Mammoth.js as the first DOCX extraction candidate**, behind a dedicated adapter and isolated parsing boundary. Do not use its generated HTML directly in the application. Convert the result into SEM's normalized document model, validate it with `docx-normalized-model.cjs`, and render all extracted text as text (never as trusted HTML).

This is a pilot decision, not a declaration that Mammoth is secure for arbitrary uploads or that the DOCX feature is implemented. The npm registry currently lists Mammoth 1.13.0 with a BSD-2-Clause license. A September 2026 advisory documents prototype pollution in versions before 1.12.2; 1.13.0 is beyond that affected range. The 1.12.3 release notes also describe a denial-of-service fix and recommend processing untrusted documents in a separate thread with a timeout. For HTML normalization, select parse5 8.1.1 (MIT): its November 2026 release includes fixes for multiple security-relevant parser and serializer issues, and package metadata identifies it as ESM-only. The normalizer is implemented behind an injected parser boundary and lazy-loads parse5. Both runtime dependencies are now installed in the isolated workspace, pinned exactly, locked, audited and exercised by CI; this does not mean the parser is ready for public uploads.

## Why this is the current candidate

Mammoth is purpose-built to convert DOCX into semantic HTML or text, supports Node.js and browser use, and exposes style-map customization. Its published package metadata identifies a BSD-2-Clause license and a Node.js 12+ engine requirement. The project documentation explicitly warns that it does **not sanitize source documents** and that untrusted input must be handled carefully.

For SEM's first release, semantic structure is more valuable than pixel-perfect Word layout. Mammoth is a reasonable candidate for headings, paragraphs, lists and table-derived content, provided the adapter maps only supported structures and clearly marks unsupported content.

References:
- https://www.npmjs.com/package/mammoth
- https://github.com/mwilliamson/mammoth.js
- https://github.com/mwilliamson/mammoth.js/blob/master/package.json
- https://github.com/mwilliamson/mammoth.js/blob/master/NEWS
- https://github.com/advisories/GHSA-89qm-22qm-xf5h

## Alternatives considered

| Library | Strengths | Concerns for SEM | Current decision |
|---|---|---|---|
| Mammoth.js | DOCX-to-semantic-HTML/text focus; style maps; Node and browser entry points; BSD-2-Clause | Does not sanitize output; not a full-fidelity layout model; needs strict isolation and adapter normalization | Preferred pilot candidate |
| docx-core / ooxml-core | Newer document model; Node/browser support; explicit model and preservation focus; Apache-2.0 | Very recent package/release and much smaller adoption signal; verify API stability, maturity and security history before relying on it | Re-evaluate for richer structural fidelity |
| officeparser | Broad Office-format and PDF coverage; AST-oriented; actively published | Broad parser surface increases review burden; its own documentation describes security as best-effort and advises additional precautions for untrusted files | Re-evaluate when multi-format ingestion is funded |

References:
- https://www.npmjs.com/package/docx-core
- https://github.com/ChristopherVR/ooxml
- https://www.npmjs.com/package/officeparser

## Required integration boundary

1. Accept only `.docx` in the first DOCX pilot. Reject `.docm`, legacy `.doc`, encrypted/password-protected files and unknown extensions.
2. Check file signature and ZIP container structure; never trust the filename or browser-provided MIME type.
3. Parse in an isolated worker/service with no network access, no secrets, no filesystem access beyond controlled temporary input, and strict CPU, memory, time, entry-count and expanded-size limits.
4. Do not execute macros, embedded objects, external relationships, linked images, fields or document scripts. Do not fetch remote resources.
5. Configure extraction to omit images or represent them as inert placeholders. Do not create data URLs or render document-supplied HTML.
6. Treat parser output as untrusted. Convert a narrowly allowlisted subset to the SEM normalized model; validate every block with `validateDocxModel`.
7. Escape/render text as text. If any HTML is retained for diagnostics, keep it out of the teacher UI and sanitize it with a separately reviewed sanitizer.
8. Preserve the original file only under a separately approved storage/privacy design. The current local prototype must not upload it.
9. Show a teacher review screen with source order, headings, paragraphs, tables, warnings and editable detected fields. Require explicit confirmation before saving a reusable template.
10. Keep original template content unchanged. SEM must not silently rewrite official sections or impose a teaching method.

## Normalization mapping for the first pilot

- Word title and heading styles → `title` / `heading` blocks.
- Paragraphs → `paragraph` blocks.
- Numbered and bulleted paragraphs → `list_item` blocks with source order retained.
- Tables → `table`, `table_row`, and `table_cell` blocks; preserve row/cell order, cell text, header-cell status, and valid `colspan` / `rowspan` metadata (including `rowspan="0"`).
- Headers and footers → separate blocks only when a separately verified extraction path can identify them reliably; Mammoth’s documented feature list does not promise header/footer extraction, so do not assume they are included.
- Page/section boundaries → do not infer pagination from Mammoth HTML. Its documented goal is semantic content rather than page-faithful layout; manual-break handling is described by the project as undocumented and subject to change. Preserve only boundaries verified by fixtures, otherwise warn that page layout may differ.
- Images, charts, equations and SmartArt → inert placeholders or explicit warnings, never silently interpreted as lesson-plan fields. Mammoth documents support for footnotes/endnotes and text boxes, but SEM must test their order and semantics before relying on them; text-box content may be emitted after its containing paragraph. Comments are ignored by default unless explicitly mapped, so SEM should keep them excluded and disclose that behavior. Tracked changes and unsupported OOXML require explicit warnings or a verified extraction path.
- Preserve Unicode exactly, including Afaan Oromoo, Amharic, Tigrigna and other scripts. Never transliterate during extraction.

The existing normalized-model validator currently checks the schema and bounded text/metadata. It is not a ZIP/XML parser and does not prove that the original file is safe.

## Release gates before enabling uploads

- [x] Create a minimal Node package workspace; do not bolt dependencies into the existing static HTML by CDN.
- [x] Pin Mammoth 1.13.0, parse5 8.1.1 and all transitive dependencies; CI generates and verifies the lockfile.
- [x] Run dependency and license checks; CI audit and license-metadata checks pass.
- [x] Add synthetic DOCX fixtures created for tests (no real school or student documents).
- [x] Test headings, lists, Unicode, basic tables and merged-cell span metadata using synthetic HTML/DOCX fixtures.
- [x] Test nested tables and ZIP local/central header consistency, including streamed data descriptors, using synthetic DOCX fixtures.
- [ ] Test empty paragraphs, headers/footers, page/section boundaries, and representative DOCX files produced by Microsoft Word and LibreOffice.
- [ ] Test oversized archives, excessive entry counts, compression bombs, path traversal entries, malformed relationships and parser timeouts.
- [ ] Verify that external relationships are never fetched and embedded content is never executed.
- [ ] Ensure parser output is normalized, validated, escaped and reviewed before template creation.
- [ ] Add a browser/UI integration test and verify the existing TXT/Markdown/CSV workflow remains unchanged.
- [ ] Publish a clear privacy notice and upload limit before inviting teachers to use the feature.

## Current implementation status

- Normalized DOCX model validator: implemented as a schema guard.
- DOCX parser adapter boundary: implemented with input/output bounds, external file access disabled, inert image conversion, normalized-model validation and tests using a stub converter.
- Structural HTML normalizer: implemented in `docx-html-normalizer.cjs`; maps headings, paragraphs, lists, tables and cells; preserves Unicode and line breaks; emits image placeholders even when images occur inside paragraphs/cells; omits active embedded content; records table hierarchy with `tableDepth`; and applies bounded output checks. Nested tables are traversed recursively, and inner-table text is not flattened into the containing outer cell. The real parse5 parser is injected by the runtime workspace.
- Isolated parser runtime: added under `teacher-assistant-mvp/docx-parser-runtime/`, with Mammoth 1.13.0, parse5 8.1.1, a generated npm lockfile, worker-thread memory limits, a parent-enforced timeout and a 10 MiB input limit. A metadata-only ZIP preflight now rejects unsafe paths, duplicate names, symlinks, encrypted/multi-disk/ZIP64 archives, missing DOCX package parts, excessive entry counts, expanded sizes and compression ratios before Mammoth runs. It also checks local-header and central-directory agreement for flags, compression method, filename, CRC and sizes; validates optional data descriptors; and rejects overlapping or shared local records. A restricted container pilot is implemented and verified in CI with a non-root user, read-only filesystem, no network, dropped capabilities, no-new-privileges, and CPU/memory/PID limits. It accepts bytes on stdin and emits normalized JSON only; no upload is written to disk. The Docker build and no-network synthetic DOCX smoke test both passed. The worker thread alone remains only a resource boundary, not an OS-level sandbox.
- Integration fixtures: a synthetic DOCX is generated during tests and passed through Mammoth, parse5, normalization and schema validation. No real school or student documents are used. Additional ZIP preflight tests cover archive structure, unsafe paths, expanded-size limits, local/central header mismatches, valid and corrupted data descriptors, and record overlap protections. Worker orchestration tests verify timeout rejection, exactly one termination request, successful result delivery and cleanup. The latest verified runtime CI run (2026-12-03, run `47113174292`) passed all 72 runtime and security tests, including nested-table hierarchy, worker timeout/cleanup, ZIP header/descriptor protections, strict XML parsing checks, and XML resource-limit tests. `npm audit --audit-level=high` reported zero known vulnerabilities; license metadata was present for all locked packages. The restricted Docker image built successfully and the no-network container smoke test passed. The XML resource guard uses Saxes 6.0.0 in a strict streaming validation pass before the isolated XML DOM proof-of-concept. Its configured limits are 2 MiB input, depth 128, 100,000 elements, 256 attributes per element, 20,000 total attributes, 64 KiB per attribute value, and 2 MiB aggregate text. The XML proof-of-concept uses `@xmldom/xmldom` 0.9.12 and rejects DTDs, custom entity references, invalid numeric character references, malformed XML and invalid namespace constructs. This parser path remains experimental and is not imported by the production DOCX worker. A pure section header/footer reference mapper is implemented and tested, but it does not yet parse `w:sectPr` XML. The existing template-builder workflow also passed separately.
- The adapter is not yet connected to the teacher upload UI. No public DOCX upload, cloud storage or deployment is enabled.
- Actual DOCX ZIP/XML extraction from a real Word file: **not implemented**. A bounded XML parser proof-of-concept and streaming resource guard exist only as isolated experiments; they are not integrated into the worker.
- Parser worker/service, dependency, upload API, cloud storage and teacher DOCX review UI: **not implemented**.
- The existing template builder still supports TXT, Markdown and CSV only, with browser-local storage.

## Next engineering task

A separate design note defines the bounded OOXML section/header/footer extraction path, package-internal relationship rules, normalized representation, XML parser review criteria and adversarial synthetic fixture matrix: `docs/SEM-OOXML-SECTION-EXTRACTION-DESIGN.md`.

The next step is to complete a focused security and resource-behavior review of the isolated XML parser proof-of-concept, including adversarial/fuzz fixtures and proof that limits are enforced before DOM allocation. If the candidate remains acceptable, integrate it only behind the isolated worker to parse `[Content_Types].xml`, package relationships and `word/document.xml`; then extract ordered `w:sectPr` references and pass them to `docx-section-map.cjs`. Keep external relationships, fragment-only links and unsupported parts out of package-part resolution. Add multi-section, default/first/even header, footer, shared-part and malformed-reference fixtures. Continue testing with synthetic documents and non-sensitive approved samples from multiple office suites. Then build the teacher review/confirmation screen. Do not enable DOCX in the file input yet.
