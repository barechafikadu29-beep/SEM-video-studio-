# SEM Teacher Assistant

This folder contains two separate prototypes:

- `index.html` — the original fixed-field, browser-local lesson planner.
- `template-builder.html` — an early Bring-Your-Own Lesson-Plan Format builder.

## Try the template builder

Open `template-builder.html` in a modern browser, select a TXT, Markdown or CSV template, confirm permission to use it, and choose **Read and detect sections**. Review and edit the detected fields, then confirm the structure and complete the generated form.

You can also choose **Try sample format** to explore the flow without preparing a file.

## Current limits

- The template builder currently parses only TXT, Markdown and CSV files up to 1 MB.
- It detects headings, simple bullet labels and labels ending with a colon; CSV uses the first row as field labels.
- Detection is heuristic. Review and correct every field before confirming.
- The review step shows a temporary preview of the uploaded text; the preview is cleared when the structure is confirmed, and the original text is not saved in the template record.
- It saves template structure and plans in the current browser's local storage only.
- JSON export is available; it is not an export back into the original DOCX/PDF/XLSX layout.
- PDF, XLSX/XLS, PPTX, ODT, scanned-image OCR, cloud sync, organization libraries, sharing, authentication and production server-side file scanning are not implemented. DOCX has a separate parser pilot, but is not enabled in this browser upload screen.
- Do not upload confidential school documents or identifiable student information into this prototype.


## DOCX parser pilot (not enabled in the UI)

A separate Node.js runtime converts synthetic DOCX fixtures through Mammoth and parse5, validates the normalized model, preflights ZIP archive metadata, and runs inside a restricted no-network container in CI. The latest verified run (#141) passed 146 runtime/security tests, including deterministic XML/ZIP and OPC relationship/path mutation checks, parser-entry resource-limit tests, UTF-8/UTF-16 compatibility, isolated XML worker checks and bounded normalized header/footer metadata validation, dependency and license checks, the restricted Docker build and the no-network container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47119038781. An experimental in-memory DOCX metadata pipeline connects ZIP preflight/part reading, package metadata, section descriptors, relationship mapping, bounded header/footer paragraph/table extraction and normalized-model merging. Its XML guard uses a development-only FXP streaming candidate before the xmldom inspection pass. It remains isolated from the production worker; uploaded DOCX files are not parsed by the browser application.

This pilot is not a teacher-facing upload feature. It has not yet been tested against a representative set of real Word documents from different office suites, and it is not connected to the template review screen. See [the DOCX parser evaluation](../../docs/SEM-DOCX-PARSER-LIBRARY-EVALUATION.md) for exact scope and remaining release gates.

## How to preview

The GitHub file view displays source code, not the running application. To run it, download the file and open it in a browser, or serve the repository folder using a local/static web server. No production deployment has been made.

## Product principle

SEM adapts to the teacher's or school's confirmed format. It does not silently replace official sections, impose a teaching method, or change existing lesson plans when a template is revised.


## Teacher-owned template formats

The product architecture and truthful format capability matrix are documented in [`docs/SEM-TEMPLATE-IMPORT-ARCHITECTURE.md`](../docs/SEM-TEMPLATE-IMPORT-ARCHITECTURE.md). The goal is for teachers to bring their own lesson-plan structure and approve SEM's detected sections before use. TXT, Markdown and CSV are available in the browser prototype; DOCX remains an experimental backend pilot and is not enabled for upload. PDF, XLSX, PPTX, ODT, HTML, RTF and OCR are planned, not implemented.


The browser prototype now supports optional teacher-authored guidance and example responses for each section. Guidance explains what belongs in a field; an example response demonstrates a possible answer without forcing a single teaching method or answer. Both are bounded to 300 characters, preserved in local templates, lesson plans and JSON backups, and remain optional for older backups. The browser prototype also accepts a header-only CSV as a reusable template definition, restores the teacher-approved structure after a page reload, and retains at most the 100 most recent locally saved lesson plans. It does not persist the uploaded source preview or sync local data between devices. The template builder CI check passed in runs #70 and #71: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47121635931 and https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47121716058.


The experimental OOXML section/relationship XML pipeline now has synthetic coverage for ordered section boundaries, Strict and Transitional namespaces, header/footer variants, relationship mapping, shared parts, malformed metadata, external-target rejection and traversal rejection. Latest DOCX runtime CI run #148 passed all 164 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47122282334. This pipeline remains a development proof-of-concept, not production upload support.


The DOCX section pilot now reads the main document and its relationship index from a synthetic ZIP through the bounded in-memory reader, then resolves section header/footer targets without extracting files or dereferencing external resources. Latest DOCX runtime workflow #152 passed 168/168 tests plus dependency audit, license checks, restricted Docker build and no-network container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47122659051. This is still a proof-of-concept; header/footer part content parsing and production worker integration remain future work.


The header/footer pilot now reads referenced parts from the DOCX ZIP, extracts multilingual paragraph text and nested table structure, preserves repeated table header rows and column spans, marks embedded visuals for review, and merges the content into a supplied normalized body model with section provenance. DOCX runtime workflow #166 passed 181/181 tests, dependency audit, license checks, restricted Docker build and network-disabled smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47123788048. The path remains experimental and is not connected to production upload.


A separate worker-thread proof-of-concept now runs the full DOCX header/footer package extraction and normalized-model merge with bounded input, time, heap and part sizes. It is not wired into or replacing the production worker. Latest DOCX runtime CI run #172 passed 186/186 tests, dependency audit, license checks, restricted Docker build and network-disabled smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47124330208. Uploads remain disabled pending independent XML security review and real Word/LibreOffice fixtures.


The isolated DOCX header/footer worker now has tests for its XML-part byte ceiling and invalid heap-budget rejection. Latest DOCX runtime CI run #173 passed 188/188 tests, dependency audit, license checks, restricted Docker build and network-disabled smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47124573328.


The isolated DOCX header/footer worker suite now additionally verifies XML-part byte ceilings and rejects invalid heap budgets before spawning. DOCX runtime workflow #175 passed all 188 tests, dependency audit, license metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47125560350.


A first-pass static review of the XML parser candidate is recorded in [the DOCX XML security review](../docs/SEM-DOCX-XML-SECURITY-REVIEW.md). It identifies compatibility false positives in the conservative DOCTYPE/entity scans and the need for an explicit XML version policy and differential tests. This is not an independent audit or production approval. The XML parser remains development-only, is not integrated into the production worker, and DOCX uploads remain disabled.


The XML adapter now explicitly accepts XML 1.0 and rejects declared XML 1.1 package parts; the added policy tests passed in DOCX runtime workflow #177, including dependency audit, licence metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47131122843. The known DOCTYPE/entity lexical false positives remain documented and unresolved; this does not approve the parser for production uploads.


The XML lexical pre-pass now distinguishes actual DTD declarations and entity references from declaration-like or entity-like text inside comments, CDATA and processing instructions. The XML 1.0 version policy is also explicit. DOCX runtime workflow #186 passed 194/194 tests, dependency audit, licence metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47132887495. These are development-pilot improvements only; more adversarial tests, real Word/LibreOffice fixtures and independent security review remain outstanding. DOCX upload remains disabled.



## Latest DOCX validation — 2026-12-03

The isolated DOCX header/footer worker proof-of-concept now includes a genuine LibreOffice-generated two-section DOCX fixture. The fixture is stored as a test-only binary with documented provenance, a fixed byte-length check and SHA-256 verification. It exercises default and first-page headers/footers, section-specific parts, a header table, and multilingual lesson content. The parser records a compatibility warning for noncanonical paragraph-property ordering rather than rejecting this fixture; duplicate section references and unsafe package relationships remain rejected.

Validation PR #7 was merged into `sem-development` after all checks passed: [PR #7](https://github.com/barechafikadu29-beep/SEM-video-studio-/pull/7). DOCX runtime workflow #214 passed **200/200 tests**, including the genuine LibreOffice fixture, dependency audit, licence metadata checks, restricted container build and network-disabled/restricted-privilege smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47140230371. Template-builder workflow #109 also passed: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47140230642.

The validation work is on `sem-development`; `main` remains unchanged. The header/footer XML extraction and merge path is still a proof of concept and is not wired into the production parser worker or teacher upload UI. A single genuine fixture is not a representative compatibility corpus. Continue with more varied Word/LibreOffice-authored fixtures, adversarial XML/ZIP tests and independent security review, then build the teacher-facing source preview and editable field-approval step. **DOCX uploads remain disabled.**


### Follow-up section-mapping regression tests — 2026-12-03

Added synthetic package-level tests for even-page header and first-page footer references, confirming that each variant maps to the correct internal part. Added a duplicate relationship-ID test to ensure ambiguous package references fail closed. DOCX runtime workflow #216 passed **202/202 tests**, including these cases, the genuine LibreOffice fixture, dependency/licence checks, restricted container build and network-disabled smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47143218239.

These are development-only tests around the isolated proof-of-concept. The production parser worker and teacher upload UI remain unchanged; DOCX uploads remain disabled.


### Strict OOXML compatibility check — 2026-12-03

Added a package-level regression fixture using Strict OOXML namespaces for the main document, section properties, OPC relationship set and header relationship type. It confirms that the isolated mapper resolves the internal header part without relying on Transitional namespace URIs. DOCX runtime workflow #217 passed **203/203 tests**, including the even-page/first-page mapping and duplicate relationship-ID cases, dependency and licence checks, restricted container build and network-disabled smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47143532498.

This remains proof-of-concept validation. No production parser integration, DOCX upload enablement, cloud storage or deployment was performed.



### Teacher template backup portability

The browser template builder now supports importing a previously exported SEM template JSON backup (maximum 256 KB). Imports are parsed as data only, checked for 1–60 sections, unique non-empty field IDs, non-empty labels, supported answer types and explicit required/optional flags, then shown in the normal teacher review screen. The teacher must still confirm the structure before SEM uses it. This is a local-browser portability feature, not cloud sync or a general-purpose DOCX/PDF importer. It does not execute imported content or upload the backup.



### Structured teacher source preview

The template review step now presents CSV files as bounded tables and formats Markdown/plain-text headings and lists into readable blocks. Markdown pipe tables are also previewed as tables. Preview rendering creates DOM elements and assigns imported text through text nodes; it does not interpret the source as HTML. The preview remains temporary and is cleared after the teacher confirms the extracted structure. Regression checks cover the supported preview branches and guard against HTML-interpreting DOM APIs. This is a text-structure preview, not a pixel-faithful reproduction of the original document layout.



The teacher's editable section labels, answer-type selectors and required checkboxes now have explicit programmatic label associations. Reorder controls announce the relevant section name to assistive technology. These changes improve keyboard and screen-reader clarity in the review step; a full assistive-technology audit is still required.


Preview initialization now receives the detected source format before rendering. CSV uploads therefore use the bounded CSV table preview immediately, rather than briefly falling back to the plain-text renderer. Regression coverage checks the format handoff and exercises Markdown rendering with a lightweight DOM model, including a markup-like string that must remain inert text.


Before approval, the template builder now warns about blank section labels, duplicate labels (case-insensitive), unsupported answer types and templates exceeding 60 sections. It keeps the teacher in the review step until these issues are corrected instead of silently dropping blank fields. The add-section control also enforces the same 60-section limit.


The review step now shows a live structure summary (total sections, required/optional counts and answer-type counts). Approval is disabled until the teacher checks an explicit review acknowledgement after comparing the proposed structure with the original format. Editing a section label, answer type or required flag clears that acknowledgement and requires another review. Adding, removing or reordering fields also resets the review state.


The review screen explicitly labels the preview as extracted source text, not the original document layout. It explains that automatic section detection is heuristic: teachers must compare detected fields against their own format, add missing sections and remove false positives before acknowledging review.


The teacher's explicit approval also covers the template title and selected language. Both appear in the live review summary, and changing either after acknowledgement clears the approval checkbox and disables confirmation until the teacher reviews the updated settings again.


During review, the selected template language is kept synchronized with the saved template metadata. Imported languages not already in the standard language list are added as a visible review option rather than silently replaced; the sample template follows the teacher's current language selection.


Lesson-plan structure detection recognizes Markdown headings, numbered and nested outline headings, Roman-numeral and lettered headings, colon-terminated labels, common English/Afaan Oromoo/Amharic section names, CSV header rows and Markdown table column headings. Detection is heuristic: it preserves outline numbering in section labels, removes exact/case-only duplicates, recognizes week/day headings in English, Afaan Oromoo and Amharic (including common weekday names), and caps detected fields at 60. Teachers must still compare, edit, reorder, add or remove detected sections before approval. This does not claim full semantic understanding or faithful conversion of the source document.


### Optional teacher guidance for each lesson-plan section

Teachers can now attach a short optional instruction or prompt to each section while reviewing a custom template. Guidance is limited to 300 characters, edited as plain text, included in JSON template backups and local saved plans, and displayed beside the matching response field when completing a lesson plan. Older backups and locally saved templates without guidance remain compatible. This helps teachers preserve school-specific instructions without forcing a single lesson-plan format.


### Nested lesson-plan outline levels

Detected numbered and Markdown headings now carry an outline level (main section through five nested levels). Teachers can correct each level in the review screen before approval. The level is preserved in template JSON backups and saved lesson plans, and nested sections are visually indented in the review. Older templates without outline metadata default to the main level. Outline levels are a presentation aid; SEM does not assume that every source document uses a formal hierarchy.


### Repeatable lesson-plan tables

The browser template builder supports an optional **Table (repeatable rows)** answer type. During teacher review, choose the table type and define 2–8 unique column headings, one per line. The generated lesson-plan form lets the teacher add or remove up to 100 rows and enter multiple activity records (each cell is limited to 500 characters). Required table sections must contain at least one non-empty cell before a plan can be saved. Table headings and row values are retained in local saved plans and exported JSON backups; older templates without table metadata continue to work.

This is a manually configured response table, not automatic conversion of every source CSV or Markdown table into a repeating group. Source table detection remains a heuristic heading suggestion. Tables are local-browser data only; no cloud sync or school sharing is provided.

### Heading-only lesson-plan sections

Teachers can add a **Section heading** to organize a long lesson plan into meaningful parts without creating an answer box. Headings use semantic heading elements, follow the selected outline level, and remain in the template backup and saved-plan structure. They cannot be marked required and do not create empty response values. This is a structural aid; teachers remain responsible for confirming that the resulting hierarchy matches their school's approved format.
