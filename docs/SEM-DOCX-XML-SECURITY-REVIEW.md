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

### 1. Conservative DOCTYPE token check can reject harmless content

The current substring check rejects the literal `<!DOCTYPE` even when it appears inside a comment or CDATA section. This is a compatibility false positive, not a reason to relax DTD rejection. Before production, replace the substring check with a parser/tokenizer-level declaration check that reliably rejects actual document type declarations while allowing the same bytes in comments or CDATA. Keep DTD processing and external entity resolution disabled.

### 2. Entity-reference pre-scan is intentionally conservative

The regular-expression scan rejects custom-looking entity references wherever they occur in the raw source, including comments and CDATA. It also relies on the subsequent strict parser to reject malformed references not matched by the expression. Before production, use a lexical/token-aware validation pass or document and test the supported XML lexical subset. Never enable custom entities or external entity resolution as a compatibility workaround.

### 3. XML declaration version policy — implemented; CI passed

The adapter now explicitly accepts XML 1.0 declarations (and documents without a declaration) and rejects declared XML 1.1 with `XML_UNSUPPORTED_VERSION`. Tests cover these cases. This change is committed on `sem-development`; GitHub Actions run #177 passed the DOCX runtime test job, dependency audit, licence metadata checks, restricted Docker build and network-disabled container smoke test: https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47131122843. Malformed declarations still rely on strict parser diagnostics and should remain in the differential mutation corpus.

### 4. Streaming guard and DOM parser need differential testing

The guard and DOM parser are separate implementations. Build a mutation corpus covering malformed start/end tags, duplicate attributes, namespace rebinding, processing instructions, comments, CDATA, character references, encoding declarations, text outside the root, and deeply nested input. Assert that malformed input is rejected consistently and that resource ceilings trigger before DOM construction. Keep this corpus in CI.

### 5. Worker limits are defence in depth, not a parser guarantee

Retain parent-enforced timeouts, bounded heaps, input and per-part byte ceilings, non-root execution, no network, and no filesystem extraction. Test worker termination under timeout and memory pressure in the actual container. Avoid relying only on parser-provided limits.

## Release gates

1. Resolve findings 1–3 with tests and a documented supported XML subset.
2. Run differential and adversarial tests for the tokenizer, DOM parser and package worker.
3. Add genuine Word and LibreOffice fixtures, with fixture provenance, hashes and expected extraction results.
4. Complete independent security review of dependency versions, parser options, ZIP handling, XML handling and worker isolation.
5. Integrate only after review acceptance; keep the XML parser dependency out of production dependencies until then.
6. Add teacher-facing source preview, field correction, explicit confirmation and clear warnings before enabling any upload workflow.
7. Re-run dependency audit, licence review, restricted container build and network-disabled smoke tests after every runtime dependency or parser change.

## Decision

**Development-only; no production integration; uploads remain disabled.** The next work should address the lexical false-positive behaviour and XML version policy, then expand real-world fixtures and independent review. Do not describe the current controls as a complete XXE or denial-of-service security guarantee.
