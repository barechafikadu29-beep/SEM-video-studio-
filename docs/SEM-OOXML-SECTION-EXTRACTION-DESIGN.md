# SEM OOXML Section, Header and Footer Extraction Design

**Status:** Experimental XML guard and section-reference mapper are unit-tested; production extraction remains disabled  
**Branch:** `sem-development`  
**Date:** 2026-12-03

## Goal

Define a separate, bounded OOXML extraction path that can preserve document section boundaries and identify header/footer content without pretending that a DOCX is a flat HTML page. The work begins with synthetic fixtures. Teacher-facing DOCX upload remains disabled.

## Non-goals

- Pixel-perfect Word pagination or page-layout reconstruction.
- Fetching external relationships, hyperlinks, images, templates or linked resources.
- Executing macros, embedded objects, fields, scripts or document-supplied code.
- Rewriting the source DOCX or inferring missing section boundaries.
- Treating headers/footers as ordinary body paragraphs.
- Adding an XML parser dependency before its maintenance, security, license and behavior are reviewed.

## Package navigation and relationship rules

A DOCX is an OPC package. The package-level relationship identifies the main document part; the main document part has its own relationship set. Relationship targets are interpreted relative to the source part when internal, while external relationships point outside the package. SEM will never dereference an external target.

The implementation must:

1. Run the existing ZIP metadata preflight before any part decompression.
2. Read only a narrow allowlist of package parts needed for this feature: `[Content_Types].xml`, `_rels/.rels`, `word/document.xml`, and `word/_rels/document.xml.rels`, plus referenced header/footer parts.
3. Enforce per-part and aggregate decompressed-byte limits before parsing XML. Enforce a maximum number of relationships and section references.
4. Parse XML with a reviewed parser configured to reject malformed XML and prohibit DTD/entity expansion, external entities, network access and filesystem access. XML parser limits must be explicit.
5. Require the expected relationship namespace and known relationship type URIs. Relationship IDs must be unique within their relationship set.
6. Resolve only `TargetMode=Internal` (or the OPC default when TargetMode is absent). Reject `External`, absolute URI schemes, query/fragment components, backslashes, NULs, encoded separators, encoded dot segments, and any normalized path that escapes the package root.
7. Resolve a part-level target relative to `word/document.xml`, then canonicalize it as a package part name. Do not pass a target to filesystem APIs or network APIs.
8. Require each referenced part to exist exactly once in the ZIP index and to have a compatible content type. Reject duplicate part names and ambiguous targets.
9. Treat a missing, malformed, unsupported or ambiguous relationship as a bounded warning or a hard parse error according to a documented policy; never silently substitute another part.

The OPC rule that internal relationship targets are relative to their source part is documented in ECMA-376 Part 2 and Microsoft Packaging API documentation. External relationships identify resources outside the package and must not be fetched by SEM.

## Section and reference model

WordprocessingML section properties can occur as an intermediate section boundary inside a paragraph's paragraph properties, and as the final section properties child of the document body. The extractor must traverse the body in document order and distinguish those positions.

Proposed normalized representation (schema version bump required before implementation):

- `section_break`: a structural marker with a stable block ID, monotonically increasing section index, source part and source order.
- `header` / `footer`: separate content blocks linked to a section index and a variant (`default`, `first`, or `even`), plus the relationship ID and canonical source part name.
- Each header/footer content block contains its own ordered child blocks; it is not flattened into body text.
- Multiple sections may reference the same header/footer part. Preserve each section-to-part reference while deduplicating the part parse internally.
- Preserve the order in which section boundaries appear in the main document. Do not invent physical page numbers.
- Missing references, unsupported reference types, malformed content and duplicate/ambiguous relationships must produce explicit warnings or fail closed.

The model must not assume that a first-page or even-page header is displayed on every page. Those are distinct variants whose effective display depends on document settings and section configuration. This pilot records the source references only; it does not calculate final rendered page appearance.

## Safe extraction scope

For the first iteration, extract only textual paragraphs, headings/styles where reliably available, lists where supported, and simple tables from header/footer parts. Represent unsupported drawings, images, charts, text boxes, fields and embedded objects with inert placeholders or warnings. Never follow relationships from header/footer parts as part of this feature.

No comment or tracked-change content is included in this path. No content is promoted into a teacher template automatically.

## XML parser dependency review

The current runtime has Mammoth and parse5, but parse5 is an HTML parser and is not the XML parser for this job. `@nodable/flexible-xml-parser` 1.11.4 (MIT) and `@xmldom/xmldom` 0.9.12 (MIT) are pinned as **development-only proof-of-concept dependencies**, not production runtime dependencies. FXP now supplies a streaming validation pass through a custom no-tree output builder, with explicit depth, per-element attribute, total element, total attribute, attribute-value and aggregate-text limits. Its own parser options provide additional depth and per-element attribute ceilings; DOCTYPE processing is disabled and the application rejects DOCTYPE before parsing. The older Saxes candidate was removed after maintenance review. The xmldom candidate still builds a DOM after the streaming pass and has no native depth/attribute ceilings. CI validates behavior and dependency health, not suitability for public uploads.

A parser choice is a separate engineering decision. Do not parse OOXML using regular expressions or a permissive HTML parser.

## Synthetic fixture matrix

Before implementation, tests must cover:

- One section with default header and footer.
- Two sections with different default headers and footers.
- First-page and even-page header references.
- One shared header part referenced by multiple sections.
- Section properties inside paragraph properties and final body section properties.
- Missing relationship ID, duplicate relationship ID and duplicate part name.
- External relationship target and absent TargetMode.
- Parent traversal, encoded traversal, encoded separators, absolute paths, URI scheme, query and fragment.
- Referenced part missing from ZIP or incompatible content type.
- Malformed relationship XML and malformed header/footer XML.
- Oversized part, aggregate decompressed-byte limit and excessive relationship count.
- Header/footer with multilingual Unicode text and nested/simple tables.
- Unsupported drawing/image/field content represented safely without external access.

Every negative fixture must assert that no external resource is requested and no filesystem path is opened.

## Release gates

- [ ] Select and pin a maintained XML parser after security/license review.
- [x] Implement a pure in-memory package-part reader with ZIP preflight and bounded decompression; production worker integration remains incomplete.
- [x] Implement canonical internal relationship resolution with adversarial path tests.
- [ ] Approve and integrate a production XML parser with bounded XML parsing and DTD/entity restrictions (experimental POC only exists).
- [ ] Implement XML section-order traversal; the pure header/footer relationship mapper is implemented and tested.
- [ ] Add normalized-model schema/version changes and dedicated tests.
- [ ] Verify Microsoft Word and LibreOffice generated fixtures (synthetic or non-sensitive approved samples).
- [ ] Build teacher review UI that shows body, sections, headers, footers and warnings separately.
- [ ] Require explicit teacher confirmation before creating a reusable template.
- [ ] Keep DOCX upload disabled until all release gates and operational controls are complete.

## References

- ECMA-376 Part 2, Open Packaging Conventions, relationship markup and internal/external target semantics: https://cdn.ooxml.dev/ecma-376/part2.pdf
- Microsoft Learn, `PackageRelationship.TargetUri`, including resolution relative to the source part: https://learn.microsoft.com/en-us/dotnet/api/system.io.packaging.packagerelationship.targeturi
- Microsoft Learn, relationships overview: https://learn.microsoft.com/en-us/previous-versions/windows/desktop/opc/relationships-overview
- FXP parser options and security limits: https://github.com/nodable/flexible-xml-parser/blob/main/docs/08-security.md
- FXP streaming parser API and custom output builders: https://github.com/nodable/flexible-xml-parser/blob/main/docs/05-output-builders.md

## Implementation progress — 2026-12-03

A first pure in-memory relationship utility has been added at `teacher-assistant-mvp/docx-opc-relationships.cjs`. It resolves package-relative targets without filesystem or network APIs and builds a relationship-ID index with duplicate-ID rejection. It rejects external targets, absolute paths, URI schemes, query/fragment components, encoded separators, encoded dot segments, parent traversal, malformed URI escapes and invalid relationship IDs. The helper intentionally does not read ZIP entries or parse XML; it accepts already-structured relationship data so the XML parser and bounded package reader remain separate decisions.

Synthetic regression coverage has been added for package-root and part-relative targets, percent-encoded ordinary characters, external targets, absolute paths, traversal variants, URI components and duplicate relationship IDs. These tests are committed on `sem-development`; CI results must be checked separately before treating them as passed.

## XML parser research update — 2026-12-03

A current shortlist review identified **`@xmldom/xmldom` 0.9.12** as a candidate for a controlled proof of concept: the package is MIT-licensed, has no runtime dependencies according to its npm metadata, and exposes a namespace-aware DOM parser. Its changelog also documents recent parser hardening, including protection against quadratic memory growth from deeply/repeatedly declared namespaces. This is a candidate only, not an approval. Before use, inspect its exact parser options and source behavior for DOCTYPE declarations, external identifiers, entity references, error escalation, depth/attribute limits and memory bounds; add adversarial tests and pin an exact version.

Two alternatives are not approved by this review:

- **`@nodable/flexible-xml-parser` 1.11.4** has explicit `maxNestedTags` and `maxAttributesPerTag` options, DTD entity processing disabled by default, and a pluggable output-builder API. The current pilot uses a custom builder to count total elements, attributes, attribute value length and text without constructing a tree in the guard pass. It is actively updated but has a smaller ecosystem than older parsers, so it remains a development-only candidate pending independent security review.
- **`fast-xml-parser`** has had multiple high-severity entity-expansion denial-of-service advisories, including bypasses involving numeric references and repeated DOCTYPE declarations in affected version ranges. Although newer releases include fixes and options such as disabling entity processing, it is not selected for this pilot without a separate adversarial review of the exact pinned release and configuration.

Research references: npm package metadata for [`@xmldom/xmldom`](https://www.npmjs.com/package/@xmldom/xmldom), its [security-related changelog](https://github.com/xmldom/xmldom/blob/master/CHANGELOG.md), FXP's [security guide](https://github.com/nodable/flexible-xml-parser/blob/main/docs/08-security.md) and [parser options](https://github.com/nodable/flexible-xml-parser/blob/main/docs/02-options.md), plus related XML parser advisories [GHSA-jmr7-xgp7-cmfj](https://github.com/advisories/GHSA-jmr7-xgp7-cmfj), [GHSA-8gc5-j5rx-235r](https://github.com/advisories/GHSA-8gc5-j5rx-235r), and [GHSA-8r6m-32jq-jx6q](https://github.com/advisories/GHSA-8r6m-32jq-jx6q).

## Current decision

The relationship resolver is an isolated first implementation step, not a complete OOXML extractor. No new XML parser dependency, ZIP decompression/part reader, XML relationship parser, header/footer parser, upload endpoint or teacher-facing DOCX upload has been added. The next step is to test and harden the helper against URI edge cases, then connect it to a bounded in-memory ZIP part reader only after that reader's decompression limits and duplicate-part handling are verified.


## Relationship resolver adversarial test update — 2026-12-03

A dedicated test suite now covers the pure relationship helper's allowed and rejected cases: source-part-relative resolution, literal dot-segment normalization, package-root escape rejection, external and absolute targets, URI schemes, encoded traversal and separators, NUL and double-encoding attempts, query/fragment components, malformed path segments, UTF-8 percent-decoding, invalid source part names, duplicate relationship IDs, malformed relationship records and the relationship-count ceiling.

The new suite is included by the existing DOCX runtime test command. GitHub Actions run **#51** for commit `a1086b9b37b5ad941b2ef654b02d0201f6f26c96` completed successfully: parser/ZIP tests, dependency audit, license metadata check, restricted container build and network-disabled container smoke test all passed. This validates the resolver's current unit-test contract; it does not yet constitute XML parsing, relationship-part parsing or header/footer extraction.

Run: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47108364321


## XML parser source inspection — 2026-12-03

The pinned upstream source for `@xmldom/xmldom` 0.9.12 was inspected (`lib/sax.js` and `lib/dom-parser.js`), rather than relying only on package marketing or README claims.

Findings relevant to SEM:

- The XML parser recognizes DOCTYPE declarations and parses an internal subset. Therefore SEM must reject any DOCTYPE before passing an XML part to this parser; accepting the parser's default DOCTYPE behavior is not an acceptable policy for untrusted documents.
- The source comments explicitly state that DTD entity recursive replacement is not implemented. The SAX handler's external-entity resolver callbacks are empty no-op methods; source inspection did not identify a file or network fetch path for external entities. This is useful evidence, but it is not a substitute for black-box tests proving no I/O.
- `DOMParser` exposes an `onError(level, message, context)` callback. Its documented default reports non-fatal errors and only throws fatal errors. SEM must provide a callback that throws on every reported level, including warnings and recoverable errors, to enforce strict rejection.
- The inspected parser has no exposed configurable maximum nesting depth or attribute count. Existing worker heap and timeout boundaries provide an outer resource ceiling, but a dedicated stress test is still required to show the configured limits terminate pathological inputs predictably.

**Decision:** `@xmldom/xmldom@0.9.12` remains a proof-of-concept candidate, not an approved runtime dependency. Before approval, build an isolated experiment that rejects DOCTYPE declarations before parsing, escalates every parser diagnostic, verifies namespace and malformed-input behavior, and tests external SYSTEM/PUBLIC identifiers, entity declarations/references, deep nesting, large attribute sets and timeout/heap behavior. Confirm with instrumentation that no filesystem or network access occurs. Do not add it to the runtime dependency list yet.

Source inspected: https://github.com/xmldom/xmldom/blob/0.9.12/lib/sax.js and https://github.com/xmldom/xmldom/blob/0.9.12/lib/dom-parser.js


## Experimental XML guard and section mapper update — 2026-12-03

The XML parser proof-of-concept now lives in `teacher-assistant-mvp/docx-parser-runtime/xml-parser-poc.cjs`. It uses `@xmldom/xmldom@0.9.12` only as a development dependency. Before DOM construction, it rejects DOCTYPE declarations, validates entity references, and runs `xml-resource-guard.cjs` through FXP 1.11.4 using a custom no-tree output builder. The streaming guard enforces: 2 MiB input bytes at the caller, nesting depth 128, 100,000 elements, 256 attributes per element, 20,000 total attributes, 64 KiB per attribute value and 2 MiB aggregate text. Every parser error fails closed. The DOM parser then performs namespace-aware structural checks and escalates parser diagnostics.

This is an experimental two-pass gate, not proof that xmldom is safe for arbitrary uploads. DOM allocation still occurs after the streaming pass, so the XML part size, isolated worker heap/time limits and operating-system container restrictions remain necessary. FXP remains a development-only candidate, not a production-approved dependency. Its parser configuration and custom builder must continue to be reviewed against the exact pinned release.

The pure `docx-section-map.cjs` mapper maps section descriptors to header/footer relationship targets. The experimental `xml-section-extractor.cjs` now parses `word/document.xml`, finds `w:sectPr` in paragraph properties and as the final body child, preserves document order, and extracts default/first/even header/footer references. The experimental `xml-relationships-extractor.cjs` parses the main document relationship part into a strict relationship-ID map. An integration test runs the extracted descriptors through the XML relationship parser and pure section mapper, including shared header parts. These components remain isolated proof-of-concept code and are not connected to the production DOCX worker.

GitHub Actions run **#75** (2026-12-03) passed all 72 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47113174292

The next task is to implement bounded XML-to-section descriptor extraction behind the isolated worker, starting with synthetic `word/document.xml` and relationship-part fixtures. Keep the mapper separate from parsing, preserve document order and section-property placement, and do not enable browser uploads.


## Section and relationship extraction proof-of-concept update — 2026-12-03

Two additional isolated modules are now implemented:

- `xml-section-extractor.cjs` validates the WordprocessingML document root/body, traverses body elements in document order, accepts section properties only in paragraph properties or as the final body child, and extracts direct header/footer references with their explicit variant and relationship ID. It supports both transitional and strict WordprocessingML namespaces and caps the document at 200 sections and six references per section. Missing/unsupported attributes become explicit warnings; duplicate variants and invalid section-property locations fail closed.
- `xml-relationships-extractor.cjs` validates the OPC relationships root and namespace, reads only direct `Relationship` elements and unqualified `Id`, `Type`, `Target`, and optional `TargetMode` attributes, caps the set at 2,000, and passes records to the existing duplicate-ID indexer. It records external relationships as metadata only; it never fetches or resolves them.

The combined synthetic test now parses section XML, parses the relationship part, and feeds both into `buildSectionMap`. It verifies section ordering, default/first/even variants, standard and strict namespace support, relationship IDs, missing/invalid reference warnings, duplicate variants, invalid section locations, shared-part reuse, and mapping of header/footer targets. It does not yet open a DOCX ZIP and does not parse actual parts from an uploaded file.

GitHub Actions run **#85** (2026-12-03) passed all 86 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47113831846

Next, parse package-level `_rels/.rels` to identify the officeDocument relationship and verify the main document part's content type using `[Content_Types].xml`. Then wire the already bounded in-memory package-part reader to these isolated XML modules inside the worker only after the parser boundary and resource policy receive a separate review. Continue to keep the UI upload control disabled.


## DOCX buffer metadata and header/footer pilot update — 2026-12-03

The isolated `docx-buffer-metadata-pilot.cjs` now connects the bounded in-memory ZIP reader to the experimental XML metadata pipeline. It reads the four core parts (content types, package relationships, main document XML and main-document relationships), derives the section map, then reads each unique referenced header/footer part. Before decompressing the header/footer set, it checks each entry exists and checks the combined expanded-size budget against the core-part read. It requires explicit header/footer content-type overrides and verifies each part's WordprocessingML root (`w:hdr` or `w:ftr`). It never follows relationships from those parts.

The current header/footer inspector counts paragraphs, tables, rows and cells and concatenates text runs in source order while preserving Unicode. It is an inspection pilot only; it does not yet normalize header/footer tables into the SEM document model, follow images, resolve fields or render layout. The synthetic ZIP fixture now tests shared header references, separate footer parts, missing parts, incorrect content types, external target rejection and aggregate expanded-size limits.

GitHub Actions run **#100** (2026-12-03) passed all 109 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47114758850

Next, convert inspected header/footer paragraphs and tables into bounded normalized blocks (including nested-table hierarchy), with inert placeholders/warnings for unsupported drawings and fields. Then add approved, non-sensitive real-world DOCX fixtures and review whether the parser candidate remains acceptable. Do not connect this experimental pipeline to the worker or enable UI uploads until the XML parser, content-type checks, ZIP part flow and review UI have received separate security and product approval.


## Header/footer normalized block extraction update — 2026-12-03

The experimental `xml-header-footer-extractor.cjs` now emits a bounded flat block sequence alongside its inspection metadata:

- Paragraphs become `paragraph` blocks with Unicode text, tabs and line breaks preserved.
- Tables, rows and cells become `table`, `table_row` and `table_cell` blocks with `tableDepth`, including nested-table traversal.
- Drawings, pictures and embedded objects become inert `image_placeholder` blocks; they are never followed or loaded.
- Dynamic field instructions are not executed; cached visible text may be retained with a warning that the field needs teacher review.
- Each block has a unique local ID and order, source part name and header/footer kind. Text and block counts are bounded.

This is a flat extraction representation only. It is not yet merged into the main document's normalized model, does not preserve complete Word styling, and does not calculate header/footer inheritance or pagination. CI run **#103** (2026-12-03) passed all 111 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47115116909

Next, define how header/footer blocks attach to sections in the normalized document schema, then add the same bounded XML block extraction for the main body only if the candidate remains acceptable. Keep the Mammoth body converter as a comparison path until real-world approved fixtures establish that the XML extraction path preserves order and meaning better. Do not switch the production worker or enable uploads yet.


## Section-linked normalized model merge update — 2026-12-03

The new `docx-header-footer-model.cjs` helper appends section-linked header/footer blocks to an existing normalized DOCX body model without mutating the original. It creates explicit `header`/`footer` wrapper blocks and clones each paragraph/table/row/cell/image-placeholder block with section index, variant, relationship ID, source part and globally unique order/ID. If one header part is shared by multiple sections, its content is attached to each section reference while retaining the same source-part identity. It propagates extraction and relationship warnings and runs the complete result through `validateDocxModel` before returning.

The buffer pilot now exposes `mergeDocxBufferMetadata`, which combines the synthetic ZIP metadata pipeline with a supplied normalized body model. This is a tested integration seam for a future worker; it is not imported by the current production worker and does not publish or store files.

GitHub Actions run **#109** (2026-12-03) passed all 117 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47115503795

Next, define and test the body/header/footer ordering contract and verify merged-model limits against larger synthetic documents. Then review the parser's security posture, fuzz the XML and ZIP boundary, and test representative non-sensitive Word/LibreOffice files. Only after those gates should a worker integration and teacher review screen be considered.


## Normalized merge ordering and scale verification — 2026-12-03

The merge contract is now explicit: existing body blocks remain first and unchanged; header/footer wrappers and their content blocks are appended in section-index order, with each reference carrying `sectionIndex`, `headerFooterKind`, `variant`, relationship ID and source-part identity. This is a logical association order, **not a claim about page rendering or exact visual placement**. Shared header/footer parts are duplicated as model blocks for each referencing section so the normalized model can represent section-specific use while retaining their common source-part identity.

Large synthetic tests cover 200 sections sharing a header, unique IDs and globally increasing block order, and rejection when the merged model exceeds its 10,000-block or 1,000,000-character normalized text budgets. GitHub Actions run **#110** (2026-12-03) passed all 120 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47115680551

The next engineering gate is a security-focused adversarial/fuzz pass over the XML and ZIP boundary, followed by review of the parser candidate's maintenance and memory behavior. No production worker integration or upload UI activation is authorized by these tests alone.


## Deterministic adversarial/fuzz smoke update — 2026-12-03

A deterministic, seeded mutation corpus was added for the XML and ZIP boundaries. It mutates well-formed XML documents, checks that parser failures use stable `XML_*` codes, exercises deep nesting and excessive attribute counts, and includes DTD, custom-entity, invalid numeric-reference and malformed-tag cases. A separate ZIP corpus mutates bytes in a synthetic DOCX archive and generates truncated/random byte buffers, checking that failures remain classified rather than leaking unexpected exceptions.

GitHub Actions run **#111** (2026-12-03) passed all 124 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47115847450

This is a deterministic smoke/fuzz corpus, not exhaustive fuzzing, formal verification, or proof of safety. The XML candidate remains a two-pass experimental parser using development-only dependencies; it is not approved for untrusted public uploads. Next work should expand the corpus with generated OPC relationship/path combinations, malformed ZIP central/local record mutations and larger synthetic section/table fixtures, then assess parser alternatives and memory/CPU behavior under container limits.


The resource guard now has default-boundary regression tests as well as small-limit unit tests: it rejects more than 100,000 elements, more than 20,000 total attributes, attribute values over 65,536 characters, and aggregate text over 2 MiB. GitHub Actions run **#113** (2026-12-03) passed all 125 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47116079542


The deterministic mutation corpus now also covers 300 generated OPC relationship target paths and 100 generated relationship-ID sets, checking that successful targets remain canonical within the package and failures always carry stable error codes. GitHub Actions run **#114** (2026-12-03) passed all 127 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47116229567


## XML guard candidate review update — 2026-12-03

The streaming guard has been switched from Saxes 6.0.0 to `@nodable/flexible-xml-parser@1.11.4` (MIT). The candidate uses FXP's CommonJS entry with a custom no-tree output builder, so the validation pass does not retain a DOM or general-purpose object tree. FXP's built-in `maxNestedTags` and `maxAttributesPerTag` options are enabled; the builder independently counts total elements, total attributes, attribute value length and aggregate text. Attribute parsing is enabled so the per-element cap is active, duplicate attributes are configured to throw, whitespace-only text is counted, and DOCTYPE is rejected before the parser is called. The existing xmldom pass remains after the guard for namespace-aware DOM inspection.

Saxes was removed from the development dependencies. The candidate comparison tests passed, and the full DOCX workflow **#124** (2026-12-03) passed all 133 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47117010385

This is a better-maintained and more resource-aware candidate than the previous Saxes guard, but it is still not production-approved. The current test suite does not prove safety against all parser bugs, malicious ZIP/XML combinations or real-world DOCX edge cases. Keep uploads disabled pending independent review and broader fixture testing.


After the guard adoption and test-suite filename cleanup, GitHub Actions run **#126** (2026-12-03) again passed all 133 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47117231851. The generated lockfile now contains FXP 1.11.4 and xmldom 0.9.12, with no Saxes package entry.


The XML parser proof-of-concept now also tests its default limits through the full `parseXmlPart` entry point—not only through the standalone guard. It rejects 129-level nesting, more than 100,000 elements, more than 256 attributes on one element, and attribute values over 65,536 characters before DOM construction. GitHub Actions run **#127** (2026-12-03) passed all 134 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47117425565


## XML encoding compatibility update — 2026-12-03

The XML proof-of-concept now accepts UTF-8 and UTF-16 XML parts with valid byte-order marks and matching declarations, rejects unsupported encodings, rejects mismatched declarations/BOMs, and rejects UTF-16 byte streams without a BOM. The tests include UTF-16 little-endian and big-endian multilingual content. This avoids an unnecessary UTF-8-only restriction on otherwise valid OPC XML parts while retaining fatal decoding and the existing byte cap.

GitHub Actions run **#130** (2026-12-03) passed all 136 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47117898894


## Isolated XML parser worker proof-of-concept — 2026-12-03

A separate `xml-parser-worker-poc.cjs` and `xml-parser-worker-runner-poc.cjs` now run the XML proof-of-concept in a Node worker thread with a 5-second parent-enforced timeout, 64 MiB old-generation heap, 16 MiB young-generation heap and 4 MiB stack. The worker returns only a small root/namespace/text summary; it does not send the DOM back to the parent. Tests cover multilingual parsing, DTD rejection, malformed XML, nesting-limit failures, input-size checks and worker-limit validation.

This worker is a security experiment only. It is not imported by the production DOCX worker and does not authorize uploads. GitHub Actions run **#133** (2026-12-03) passed all 139 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47118168317


The isolated XML worker tests now also cover UTF-16 multilingual XML and rejection of inputs above the default 2 MiB XML byte cap before spawning a worker. GitHub Actions run **#134** (2026-12-03) passed all 141 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47118383044


## Normalized model header/footer metadata validation — 2026-12-03

The normalized model validator now explicitly validates the section metadata added by the header/footer merge: section indexes (0–199), header/footer kind, default/first/even variant, relationship ID syntax, canonical source-part paths, wrapper-kind consistency and agreement between block and location section indexes. It also validates table depth, header-cell markers, row/column spans and block reasons. Source-part paths reject absolute paths, traversal segments, backslashes, encoded paths, URI/query/fragment syntax and NUL characters. This closes the gap where extra metadata fields were previously accepted without schema checks.

GitHub Actions run **#138** (2026-12-03) passed all 145 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47118772408


The normalized merge helper now also caps its input metadata at 200 ordered sections, six references per section and 64 unique header/footer parts, matching the bounded part reader. It rejects gaps in section indexes and malformed metadata before adding blocks. GitHub Actions run **#141** (2026-12-03) passed all 146 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47119038781


## XML-to-section-map extraction proof-of-concept — 2026-12-03

Two new isolated readers now connect the XML representation to the existing pure section mapper:

- `docx-section-xml-poc.cjs` reads the main document XML and discovers paragraph-level `w:pPr/w:sectPr` section boundaries plus the final body-level `w:sectPr`. It emits ordered section indexes and header/footer references, supports Transitional and Strict WordprocessingML/relationship namespaces, treats an omitted reference type as `default`, and reports missing relationship IDs or unsupported variants as warnings.
- `docx-relationships-xml-poc.cjs` parses the OPC package relationship set, validates its namespace and direct child elements, caps relationship count and attribute lengths, rejects duplicate IDs, and returns the existing strict in-memory relationship index. It does not dereference targets.
- `docx-section-pipeline-poc.cjs` composes both readers with `buildSectionMap`, resolving only header/footer relationships. Shared parts are deduplicated; missing/wrong-type relationships are warnings; external or unsafe header/footer targets fail closed. Unrelated external hyperlinks are not fetched.

The new synthetic suite covers multiple sections, default/first/even variants, Strict namespaces, missing IDs, invalid variants, duplicate references, missing/wrong relationship types, shared parts, external targets, traversal targets and relationship limits. The XML/relationship readers remain experimental and are not imported by the production DOCX worker. They consume already supplied XML buffers; they do not yet read header/footer parts from the DOCX ZIP or normalize those parts into the model. Production upload remains disabled.


## DOCX ZIP-to-section-map adapter — 2026-12-03

`docx-section-package-poc.cjs` now requests only `word/document.xml` and `word/_rels/document.xml.rels` through the bounded in-memory part reader, then passes those buffers through the experimental XML/relationship pipeline. This verifies the section map against a synthetic DOCX ZIP package rather than hand-supplied XML buffers. Tests cover canonical target resolution, missing relationship parts, invalid ZIP input, external targets, traversal targets and per-part byte caps.

The latest DOCX runtime workflow **#152** passed all 168 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47122659051.

Still not implemented: loading the mapped header/footer XML parts from the ZIP, parsing their content, merging them into the normalized document model, and integrating the full path into the isolated production worker. The package adapter is a proof-of-concept only; no upload control is enabled.


## Header/footer content extraction and normalized merge — 2026-12-03

The pilot now reads the mapped header/footer XML parts from the DOCX ZIP through the bounded in-memory reader and normalizes their content into inert SEM blocks:

- Paragraph text, multilingual Unicode, tabs and explicit line breaks are extracted without inserting whitespace from XML indentation.
- Tables, rows, cells and nested-table depth are preserved; repeated header rows and merged-column spans are represented as metadata.
- Cached field text may be shown, but field instructions are never evaluated.
- Drawings/objects and alternative embedded content are not dereferenced; they become placeholders or warnings.
- The package-level helper can merge extracted header/footer blocks into a supplied normalized body model while retaining section index, reference variant, relationship ID and source-part provenance.

The latest DOCX runtime workflow **#166** passed all 181 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47123788048.

This remains an experimental path. It is not wired into the production worker, and the XML DOM parser has not been approved for untrusted production uploads. Real representative Word/LibreOffice fixtures, full worker isolation and security review are still release gates.


## Isolated header/footer package worker proof-of-concept — 2026-12-03

A separate worker-thread runner now executes the complete package-level header/footer extraction and normalized-model merge pilot away from its caller. Defaults are a 10 MiB input cap, 10-second parent-enforced timeout, 96 MiB old-generation heap, 24 MiB young-generation heap, 20 MiB per requested part, 50 MiB combined requested-part cap and 2 MiB per XML part. It returns only the normalized model, section/part counts, warnings and loaded-byte total. It is a standalone proof-of-concept and does not modify or replace the existing production DOCX worker.

GitHub Actions run **#172** passed all 186 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47124330208.

The next gate is an independent security review and representative real-world Word/LibreOffice fixtures. The candidate XML dependency is still a development dependency; uploads remain disabled.


The isolated header/footer worker suite now additionally verifies XML-part byte ceilings and rejects invalid heap budgets before spawning. Latest DOCX runtime workflow **#173** passed all 188 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47124573328.
