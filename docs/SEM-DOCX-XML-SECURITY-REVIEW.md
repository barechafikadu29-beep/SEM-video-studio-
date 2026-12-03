# SEM DOCX XML security review — first-pass static assessment

**Date:** 2026-12-03  
**Scope:** `docx-parser-runtime/xml-parser-poc.cjs`, `xml-resource-guard.cjs`, and their current tests.  
**Review type:** First-pass source review and test-coverage assessment. This is not an independent penetration test, third-party audit, or production approval.

## Current status

**Not approved for untrusted production uploads.** The XML components remain development-only proof-of-concepts and are not imported by the production DOCX worker. Keep DOCX uploads disabled until the release gates below are satisfied.

## Existing defensive controls observed

- XML input must be a non-empty Buffer and is capped at 2 MiB by default.
- UTF-8 decoding is fatal; UTF-16 requires a matching byte-order mark, and declared encodings are constrained to UTF-8/UTF-16.
- DTD/DOCTYPE input is rejected before the DOM parser is called; custom entity references are rejected.
- A streaming pre-pass applies finite limits to nesting depth, element count, per-element and aggregate attribute counts, attribute-value length and aggregate text.
- Duplicate attributes are configured to throw in the streaming pass.
- DOM parser diagnostics are escalated to errors, and namespace bindings receive an additional validation pass.
- The package worker proof-of-concept runs separately with parent-enforced time and heap limits. These controls reduce risk but do not establish parser safety.

## Findings and required work

### 1. DOCTYPE-like text in comments and CDATA — addressed in the pilot; CI passed

A dedicated lexical pre-pass now masks comments, CDATA sections and processing instructions before checking for an actual `<!DOCTYPE` token. The resource guard uses the same check. Tests confirm that harmless declaration-like text is accepted in comments/CDATA and that real DTD declarations (including declarations following comments or processing instructions) are still rejected. DOCX runtime workflow #214 passed all 200 tests, including the genuine LibreOffice-generated two-section fixture, dependency audit, licence checks, restricted container build and network-disabled smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47140230371. This is a small project-specific lexical guard, not a replacement for a standards-compliant parser or independent security review.

### 2. Entity-reference scan — improved; further differential testing required

The entity-reference scan now applies only after comments, CDATA and processing instructions have been masked, so entity-like literal text in those regions is not mistaken for a reference. It still rejects custom entity references in document text and attributes, validates numeric character references against the XML 1.0 character range, and leaves complete well-formedness validation to the strict parser. The scanner is intentionally narrow and must continue to be tested against malformed references, quoted attribute values, namespace declarations and lexical edge cases. Never enable custom entities or external entity resolution as a compatibility workaround.

### 3. XML declaration version policy — implemented; CI passed

The adapter now explicitly accepts XML 1.0 declarations (and documents without a declaration) and rejects declared XML 1.1 with `XML_UNSUPPORTED_VERSION`. Tests cover these cases. This change is committed on `sem-development`; GitHub Actions run #177 passed the DOCX runtime test job, dependency audit, licence metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47131122843. Malformed declarations still rely on strict parser diagnostics and should remain in the differential mutation corpus.

### 4. Streaming guard and DOM parser need differential testing

The guard and DOM parser are separate implementations. Build a mutation corpus covering malformed start/end tags, duplicate attributes, namespace rebinding, processing instructions, comments, CDATA, character references, encoding declarations, text outside the root, and deeply nested input. Assert that malformed input is rejected consistently and that resource ceilings trigger before DOM construction. Keep this corpus in CI.

### 5. Worker limits are defence in depth, not a parser guarantee

Retain parent-enforced timeouts, bounded heaps, input and per-part byte ceilings, non-root execution, no network, and no filesystem extraction. Test worker termination under timeout and memory pressure in the actual container. Avoid relying only on parser-provided limits.

## Release gates

1. Continue the supported XML-subset and malformed-input tests; findings 1 and 2 have initial pilot fixes, and the XML 1.0 version policy is implemented.
2. Expand differential and adversarial tests for the tokenizer, DOM parser and package worker, including malformed comments/CDATA, attribute quoting, XML declaration grammar, text outside the root and unusual namespace bindings.
3. Add more genuine Word and LibreOffice fixtures, with fixture provenance, hashes and expected extraction results. One genuine LibreOffice two-section fixture is now covered by the isolated header/footer worker proof-of-concept; this is not a representative compatibility corpus.
4. Complete independent security review of dependency versions, parser options, ZIP handling, XML handling and worker isolation.
5. Integrate only after review acceptance; keep the XML parser dependency out of production dependencies until then.
6. Add teacher-facing source preview, field correction, explicit confirmation and clear warnings before enabling any upload workflow.
7. Re-run dependency audit, licence review, restricted container build and network-disabled smoke tests after every runtime dependency or parser change.

## Decision

**Development-only; no production integration; uploads remain disabled.** The initial lexical false-positive fixes and XML 1.0 policy pass CI, and one genuine LibreOffice two-section fixture is covered by the isolated header/footer proof-of-concept. More adversarial tests, additional Word/LibreOffice fixtures and independent review are still required. Do not describe the current controls as a complete XXE or denial-of-service security guarantee.
