# SEM Teacher-Owned Template Builder — Release Checklist

**Status:** QA plan drafted; manual release checks have not yet been performed.  
**Prototype:** `teacher-assistant-mvp/template-builder.html`  
**Current development baseline:** `240aa2eee3264d4754b173ee69533bed5b63f8cd`  
**Release posture:** Experimental browser prototype. Do not enable school-wide or production uploads from this checklist alone.

## 1. Current capability boundary

| Capability | Current status | Release note |
|---|---|---|
| Plain text (.txt) input | Available in browser prototype | Local browser processing |
| Markdown (.md) input | Available in browser prototype | Structured text preview; not original layout |
| CSV (.csv) input | Available in browser prototype | First row supplies section labels; bounded preview |
| SEM template JSON backup | Available | Import/export portability only; not cloud sync |
| DOCX | Isolated backend parser pilot only | Not enabled in the browser upload UI |
| PDF, XLSX, PPTX, ODT, RTF, HTML | Not implemented in the upload flow | Do not advertise as supported |
| Scanned-image OCR | Not implemented | Do not advertise as supported |
| Cloud storage, sharing, organization template library | Not implemented | Browser-local storage only |

Automatic section detection is heuristic. A teacher must compare the proposed structure with the original format, correct names and order, add missing sections, remove false positives, review answer types and required fields, and explicitly approve the final structure.

## 2. Manual teacher acceptance tests

Run these checks with synthetic, non-confidential lesson plans. Record browser/version, device size, tester, date, outcome, and any issue. Do not use real student records or confidential school documents.

### A. Bring-your-own-format workflow

- [ ] Open the template builder in a clean browser profile.
- [ ] Confirm the file picker offers only TXT, Markdown and CSV, plus the separate SEM JSON backup option.
- [ ] Confirm the permission acknowledgement is required before analysis.
- [ ] Import a TXT template with numbered headings, nested headings, blank lines and ordinary explanatory paragraphs.
- [ ] Import a Markdown template with headings, bullet lists and a pipe table.
- [ ] Import a CSV with quoted commas, escaped quotes and a header row.
- [ ] Confirm preview is described as extracted source text, not a pixel-faithful original document.
- [ ] Confirm preview content is temporary and is cleared after approval.
- [ ] Confirm the UI never claims heuristic detection is complete or guaranteed.

### B. Teacher correction and approval

- [ ] Add a missing section and give it a clear name.
- [ ] Rename a false-positive section.
- [ ] Remove a section that does not belong in the teacher's format.
- [ ] Reorder sections and verify the order in the completed form.
- [ ] Change answer types and required/optional settings.
- [ ] Confirm blank labels, duplicate labels, unsupported answer types and more than 60 fields prevent approval.
- [ ] Check the live summary after every edit.
- [ ] Acknowledge review, then change the title, language, a field label, answer type or required state; approval must be revoked.
- [ ] Confirm a teacher cannot complete the generated form until the final structure is approved.

### C. Multilingual and curriculum fit

- [ ] Test English section headings and weekly/day-by-day formats.
- [ ] Test Afaan Oromoo headings and weekday labels with native-speaker review.
- [ ] Test Amharic headings and weekday labels with native-speaker review.
- [ ] Test a mixed-language template containing Unicode, punctuation and locally used curriculum terms.
- [ ] Ask teachers from different grades, subjects and school contexts to verify terminology and ordering.
- [ ] Record missed headings and false positives; do not silently translate or rename official sections.

### D. Keyboard, accessibility and responsive use

- [ ] Complete the workflow using only keyboard navigation.
- [ ] Verify visible focus indicators and logical focus order.
- [ ] Verify every input has a meaningful programmatic label.
- [ ] Verify reorder controls identify the section they move.
- [ ] Verify live review feedback is announced without stealing focus.
- [ ] Test at 320px, 360px, 390px, tablet and desktop widths.
- [ ] Verify there is no horizontal page overflow and all actions remain reachable.
- [ ] Perform a screen-reader check with at least one supported screen reader/browser combination.

### E. Backup, persistence and privacy

- [ ] Export a reviewed template to JSON and import it into a clean browser profile.
- [ ] Compare title, language, field IDs, labels, order, answer types and required flags after round-trip.
- [ ] Verify malformed, oversized, duplicate-ID and unsupported-type JSON is rejected safely.
- [ ] Save a synthetic lesson plan, reload the page and verify only intended local data is restored.
- [ ] Verify uploaded source text is not stored in the template record or lesson-plan record.
- [ ] Inspect browser network activity and confirm this prototype does not transmit selected files or plan contents.
- [ ] Verify the UI explains that local browser storage is device/browser-specific and does not provide cloud sync.
- [ ] Test clearing site data and document the expected loss of locally stored plans.

## 3. Security and engineering release gates

These are required before any real document-upload capability is enabled:

- [ ] Independent security review of parser boundaries, archive handling, XML parsing, resource limits and error handling.
- [ ] A representative, legally usable fixture corpus from multiple Word/LibreOffice versions and document styles.
- [ ] Adversarial tests for malformed files, decompression bombs, path traversal, external relationships, embedded objects and oversized structures.
- [ ] End-to-end file-size/type validation at every trust boundary; never trust browser file extensions or MIME types alone.
- [ ] Isolated parsing with explicit CPU, memory, time, network and filesystem limits.
- [ ] Malware scanning and retention/deletion policy appropriate to the eventual hosting environment.
- [ ] Authorization and tenant isolation before school accounts or shared template libraries exist.
- [ ] Teacher-visible preview, correction, approval and rejection paths for every supported source format.
- [ ] Clear data retention, privacy notice, consent and incident-response procedures.
- [ ] Reproducible CI passing on the exact candidate commit, plus manual acceptance evidence.

**Important:** The current DOCX parser pilot is not connected to the browser template builder. Its successful automated tests do not authorize DOCX uploads or establish production security approval.

## 4. Verified automated baseline

At feature-branch head `240aa2eee3264d4754b173ee69533bed5b63f8cd`, the following GitHub Actions workflows completed successfully on 2026-12-03:

- Template builder: 28/28 regression tests passed; syntax and required-feature checks passed. [Workflow run](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47157128639)
- Chromium browser checks: 7/7 tests passed, including keyboard approval and a 320px narrow-screen layout check. [Workflow run](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47157128631)
- DOCX parser runtime: 203/203 tests passed; dependency audit, licence checks, restricted container build and network-disabled smoke test passed. [Workflow run](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47157128725)

Automated tests are not a substitute for the manual checks above, independent security review, or a representative compatibility corpus.

## 5. Release decision

Until all applicable release gates are evidenced and reviewed:

- Keep document uploads limited to the currently implemented local TXT, Markdown and CSV prototype.
- Keep DOCX, PDF, XLSX, PPTX, ODT, RTF, HTML and OCR unavailable in the UI.
- Do not deploy, publish, merge to `main`, or enable school-wide use based only on passing CI.
- Preserve teacher control: SEM may suggest a structure, but must not silently overwrite an official or teacher-owned lesson-plan format.
