# ADR 0003: Media generation and human approval lifecycle

- **Status:** Proposed
- **Date:** 2026-12-06
- **Decision owners:** SEM product owner, editorial lead and privacy reviewer
- **Scope:** AI-assisted scripts, translations, narration, images, video and publishing

## Context

SEM intends to transform teacher-provided material into multiple learning formats and languages. Generation may involve external providers, long-running jobs, retries, storage, licensing and public distribution. AI output can be inaccurate, age-inappropriate, culturally unsuitable or rights-infringing.

## Proposed decision

1. Every media project records its owner/workspace, audience, grade/age band, subject, learning objective, source material, source rights, target language, output format and destination intent.
2. Generation is an asynchronous job with a stable job ID, idempotency key, explicit state, timestamps, provider/model metadata, bounded retries, cancellation and cost/usage tracking.
3. Generated artifacts are private drafts. A successful job never publishes content or marks it approved.
4. Each content version retains its script, source references, language, assets, captions/transcript, reviewer feedback and generation provenance.
5. Human review covers factual accuracy, pedagogical suitability, age appropriateness, language quality, accessibility, cultural context, copyright/consent and brand standards.
6. Approval applies to an exact content version and destination scope. Any material edit, regeneration, translation change or asset replacement invalidates the prior approval for the changed version.
7. Publication requires a separate authorized action for each destination. The system records approver, timestamp, version, destination, result and provider response.
8. Publishing credentials are stored through secure provider authorization, never in browser-visible workspace records, exported JSON or student data.
9. The system supports rejection, return-for-editing, correction, unpublish/takedown and archived versions. Prior approved versions remain auditable.
10. Content involving learners, their images, voices or personal information requires appropriate informed consent and school/guardian authorization. Default to not using identifiable child media.
11. AI-generated facts and curriculum references must be checked. Never fabricate sources, quotes, standards or textbook page references.
12. Copyright and licensing metadata is required for user-supplied and generated assets. Do not imitate a living artist's distinctive style or reproduce protected third-party media beyond permitted use.

## Required verification before production

- Job retries do not create duplicate billable work or duplicate artifacts.
- Cancellation, timeout, provider failure and partial-output recovery are tested.
- Cost limits, quotas, rate limits and human approval for paid services are enforced.
- Approval is bound to a content hash/version and destination; changed content requires re-review.
- Reviewers can see source materials, provenance, language and quality checks.
- Child-safety, consent, copyright, accessibility and language review are included in acceptance tests.
- Publication and takedown actions are auditable and access-controlled.
- No content can reach a public destination through an unapproved background job.

## Consequences

- Media generation and publication are separate workflows.
- Human review adds time but protects learners, teachers, schools and the SEM brand.
- Provider adapters reduce lock-in but do not remove provider-specific privacy, rights or cost obligations.
- This ADR does not authorize provider purchases, account connections, public publishing or deployment.

## Alternatives rejected

- **Auto-publish when generation completes:** rejected because generation is not editorial approval.
- **One approval covers every language/destination forever:** rejected because translations and destinations introduce separate risks.
- **Store provider tokens in local browser data:** rejected because browser backups and local profiles are not secret stores.
