# ADR 0004: AI media job orchestration, reliability and cost controls

- **Status:** Proposed
- **Date:** 2026-12-06
- **Decision owners:** SEM product owner, engineering lead, privacy reviewer and editorial lead
- **Scope:** Asynchronous AI-assisted generation of scripts, translations, narration, images, video, captions and related learning assets
- **Relationship:** Complements ADR 0003 (media generation and human approval lifecycle); does not authorize provider connections, paid usage or production deployment

## Context

Media generation can take seconds to hours, can fail after partial work, and may incur provider charges. A browser tab can close, a user can retry, a provider can time out after completing work, or a cancellation can race with a completion callback. A naive request-per-click design risks duplicate charges, duplicate assets, lost work, uncontrolled retries, stale results and accidental publication.

SEM also serves teachers and schools with different permissions, budgets, languages and data classifications. Job orchestration must preserve tenant boundaries and teacher control while remaining understandable on mobile and low-bandwidth connections.

## Proposed decision

### 1. Separate project, job and artifact

- A **media project** is the teacher/editor-owned creative task and its brief, source references, audience, target languages and destinations.
- A **generation job** is one bounded execution request for a specific operation and immutable input version.
- An **artifact** is an output (script, translation, audio, image, video, captions, thumbnail or package) with provenance, storage metadata and content version.
- A project may have multiple jobs and artifacts. Retrying a failed job must not overwrite a previously approved artifact.
- A job is not a publication request. Job completion never grants approval or publishing permission.

### 2. Use an explicit job state machine

Proposed states:

| State | Meaning |
|---|---|
| queued | Validated and waiting for capacity |
| claimed | A worker has a time-bounded lease |
| running | Provider operation is in progress |
| cancel_requested | Cancellation requested; worker/provider may still be completing |
| succeeded | Output verified and artifact metadata committed |
| failed | Terminal failure with safe error category |
| cancelled | Cancellation confirmed; no further result will be accepted |
| expired | Job exceeded its permitted lifetime without a recoverable outcome |

Allowed transitions:
- queued -> claimed
- claimed -> running, queued, failed or cancel_requested
- running -> succeeded, failed or cancel_requested
- cancel_requested -> cancelled, succeeded or failed
- queued -> cancelled
- claimed/running -> expired only through a recovery policy that records the previous lease and reconciles provider status first

Terminal states are succeeded, failed, cancelled and expired. A retry creates a new job linked to the prior job; it does not silently reopen a terminal record. If a provider supports safe status reconciliation, the system may resume the same provider operation using its provider job ID, but must preserve the original SEM job identity and audit history.

Every transition is server-validated, timestamped and attributable to an actor or system worker. Clients may request actions; they cannot set authoritative job state.

### 3. Make submission idempotent

- Each user submission includes a client-generated request token unique within the authenticated tenant and operation scope.
- The server derives tenant and actor identity from the authenticated session; never trust client-supplied owner or tenant IDs.
- A uniqueness constraint prevents a duplicate active submission for the same tenant, request token and immutable operation payload.
- Store a canonical payload hash and schema version. Reusing a token with a different payload returns a conflict rather than reusing the old result.
- Provider idempotency keys are derived server-side and stored separately from user-visible identifiers.
- If a provider has no idempotency support, use a reconciliation window and mark uncertain outcomes for review instead of blindly resubmitting and risking duplicate charges.

### 4. Lease workers safely

- Workers claim jobs using an atomic server-side operation and receive a random lease token plus expiry.
- Only the current lease holder may heartbeat, record progress or commit the result.
- Expired leases are not proof that the provider stopped. Before retrying, reconcile the provider job ID or mark the outcome uncertain.
- A stale worker cannot overwrite a newer attempt's result.
- Worker clocks are advisory; lease expiry is evaluated by trusted server/database time.
- A worker must never hold a database transaction open while waiting for a slow external provider.

### 5. Bound retries and failure handling

- Classify errors as validation, authorization, rate limit, provider unavailable, timeout, content/policy rejection, storage failure, cancellation or unknown.
- Retry only transient classes, with exponential backoff and jitter, a bounded attempt count and a maximum job lifetime.
- Respect provider Retry-After guidance when available.
- Do not automatically retry invalid input, authorization failures, policy rejections or content-rights failures.
- Preserve partial outputs as quarantined, non-approved artifacts only when they can be safely inspected; otherwise delete temporary data under a documented retention rule.
- Surface a safe user-facing explanation and a correlation ID. Do not expose provider credentials, raw stack traces or sensitive prompt contents in client errors.
- Manual retry creates a linked new job and shows the expected cost/limits before submission.

### 6. Treat cancellation as a request, not an instant guarantee

- The UI offers cancellation while a job is queued or running.
- The server records cancel_requested; the worker attempts provider cancellation when supported.
- If cancellation races with completion, reconcile the provider status. A valid output may be stored as an unapproved artifact, but must not be published.
- If the provider cannot cancel, disclose that work may continue and charges may still occur.
- A cancelled job must not be silently resubmitted.

### 7. Enforce budgets, quotas and cost transparency

- Define limits by platform, school/tenant, user, provider, operation type and time window.
- Estimate cost before paid generation where possible; show estimate, currency, assumptions and uncertainty.
- Require a configured budget and authorized approval before any paid operation. No default paid-provider activation.
- Enforce hard limits server-side; client-side counters are informational only.
- Track estimated and actual provider usage, including uncertain/partial charges, and reconcile provider invoices or usage reports where available.
- Provide rate limits, concurrency caps, queue priority and abuse detection without allowing one tenant to starve others.
- Support a zero-paid mode in which only configured free/local tools are available.

### 8. Protect prompts, source files and generated assets

- Apply data classification before selecting a provider. Do not send identifiable learner information, private school records, credentials or confidential staff data to external providers by default.
- Minimize prompt content and remove unnecessary identifiers. Keep provider payloads separate from public project metadata.
- Record provider, model/version, region if available, processing purpose, retention terms and whether the provider may use inputs for training.
- Do not assume a provider's deletion API guarantees deletion from backups or logs; document the actual provider terms.
- Store temporary inputs and outputs in private, access-controlled storage with short-lived signed access.
- Validate MIME type, file size, duration, dimensions and content metadata before accepting artifacts.
- Scan uploads and generated files where supported; quarantine suspicious or malformed assets.
- Keep credentials in a server-side secret store or secure OAuth connection, never in browser storage, exports, prompts or logs.

### 9. Preserve provenance and version binding

Each job records:
- Project and immutable input version.
- Source-material references and rights/permission metadata.
- Operation type, requested language, output format and audience/age band.
- Provider/model and relevant settings, subject to safe disclosure.
- Request token, payload hash, attempt count, timestamps, lease/worker references and correlation ID.
- Estimated/actual usage and cost status.
- Result artifact IDs, content hashes and validation status.
- Safe error category and retry/cancellation history.

Artifacts retain source links, language, creator/worker provenance, content hash and version. A changed input, regenerated output, translation edit or replaced asset creates a new version and invalidates prior approval for the changed version, consistent with ADR 0003.

### 10. Keep review and publication separate

- A succeeded job produces a private, unapproved artifact.
- Quality checks may flag factual, pedagogical, language, age, accessibility, copyright or consent issues; automated checks cannot approve content.
- Human review applies to an exact artifact version and destination scope.
- Any material edit or regeneration requires renewed review.
- Publishing is a separate authorized command with its own idempotency key and audit event.
- Background workers, callbacks and provider webhooks cannot publish content.
- A job's provider callback must be authenticated, replay-protected and correlated to the expected job/attempt before any state change.

### 11. User-visible progress and recovery

The interface should distinguish:
- Waiting, starting, generating, finalizing, completed, failed, cancellation requested and cancelled.
- Whether the job is local, queued on the server or running with a provider.
- Whether an artifact is draft, needs review, approved or published.
- Estimated wait/cost when reliable; otherwise say unavailable rather than inventing a number.
- Retry availability and whether retry may incur another charge.
- A stable job reference and support/correlation reference.

A browser refresh or lost connection must not create a second job. The teacher can return to the project and inspect the server-confirmed job state. Local unsent drafts remain clearly separate from server-accepted jobs.

## Proposed logical records (not a production schema)

- media_project: tenant, owner, brief, audience, source references and project version.
- media_job: tenant, project, operation, input version, request token, payload hash, state, attempt, lease, timestamps, provider reference, cost and safe error category.
- media_job_event: append-only transition and actor history.
- media_artifact: job, project, content hash, storage reference, media type, language, provenance and validation state.
- provider_usage: provider, model, job, estimated/actual units, currency, reconciliation state and billing reference.
- media_review: artifact version, reviewer, checklist, decision, feedback and timestamp.
- media_publication: approved artifact version, destination, actor, idempotency key, status and external reference.

These are conceptual records only. Tenant ownership must be server-derived and enforced by database authorization. No production schema, RLS policy, grant or provider credential should be changed under this ADR.

## Required verification before implementation

1. Duplicate submission with the same request token creates one SEM job and no duplicate provider call.
2. Same token with a different payload is rejected as a conflict.
3. A stale worker lease cannot commit progress or artifacts.
4. Worker crash before provider submission, during provider execution and after provider completion is recoverable without blind duplicate billing.
5. Retry policy respects error class, attempt cap, backoff and maximum job lifetime.
6. Cancellation before claim, during execution and racing with success is deterministic and audited.
7. Provider callback/webhook replay and forged job references are rejected.
8. Tenant A cannot inspect, cancel, retry or retrieve Tenant B's jobs or artifacts.
9. Cost caps and concurrency quotas are enforced server-side under concurrent requests.
10. Paid provider use is impossible when the tenant/platform budget is absent or exhausted.
11. Provider timeout and cloud-storage failure preserve safe job history and do not mark an artifact approved.
12. No job state or callback can invoke publication; publication requires a separate authorized approval-bound command.
13. Prompt and log inspection confirms secrets and unnecessary learner data are not exposed.
14. File validation and artifact retrieval enforce type, size, access and retention rules.
15. Browser reload, offline transition and repeated clicks do not create duplicate jobs.

## Consequences

- **Benefits:** fewer duplicate charges, recoverable work, clear user progress, tenant-level cost control and strong separation between generation and publication.
- **Costs:** additional job/event state, reconciliation logic, monitoring and provider-specific adapters.
- **Limitations:** provider idempotency, cancellation, usage reporting and data-retention guarantees vary. SEM must represent uncertainty honestly rather than promise exactly-once provider execution.
- **Operational requirement:** an accountable operator must monitor stuck jobs, uncertain charges, queue health, provider incidents and retention/deletion requests.

## Alternatives rejected

- **One synchronous browser request per generation:** rejected because browser lifetime and network reliability are not adequate for long-running work.
- **Retry every timeout automatically:** rejected because provider completion may be uncertain and duplicate charges may result.
- **Treat cancellation as guaranteed:** rejected because provider APIs may not support cancellation or may race with completion.
- **Auto-publish successful outputs:** rejected because technical completion is not editorial approval.
- **Trust client-supplied tenant, cost or job state:** rejected because clients are untrusted and can be modified.
- **Unlimited retries and budgets:** rejected because they create financial and abuse risks.

## Open decisions for owner review

- Which free/local generation tools are acceptable for the first prototype, and what compute limits apply?
- Which provider categories may receive teacher-owned source material after privacy and rights review?
- What are the default job, file, duration, concurrency and cost ceilings for the initial pilot?
- Which school/editor roles may approve paid generation, and what spending thresholds require a second approver?
- Which retention periods apply to prompts, temporary files, artifacts, job events and provider usage records?
- Which content classes are never eligible for external provider processing?
