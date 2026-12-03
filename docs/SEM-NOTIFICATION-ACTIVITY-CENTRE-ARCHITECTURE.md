# SEM Notification and Activity Centre Architecture

Document version 0.1 | Proposed shared platform capability | 2026-12-03

## 1. Purpose

Provide one privacy-aware notification and activity service that can be reused by SEM's Teaching Assistant, School Experience Hub, Teacher Network, Tutor Marketplace, Intelligent Scheduling, Virtual Classroom, School Management, Media Studio and Challenge & Rewards.

The service informs the right person about a relevant event at the right time, in the right language and channel, without exposing private school, family, tutor or learner information. It is a platform capability, not a new social feed and not a substitute for safeguarding escalation or official school records.

**Status:** architecture proposal only. This document does not claim that notification tables, APIs, email, push, SMS or in-app delivery are implemented.

## 2. Design principles

- User and workspace scoped: every notification has an explicit recipient and, where relevant, an organization/workspace context.
- Least privilege: recipients see only what they are authorized to see when they open the underlying resource.
- Privacy by default: notification payloads contain minimal information; sensitive content remains behind authenticated access checks.
- Human control: users can configure non-critical channels and frequency; required security and safeguarding notices cannot be silently disabled where policy or law requires delivery.
- Reliable delivery: durable event capture, idempotency, retries, expiry, observability and dead-letter handling.
- Accessible and inclusive: localization, screen-reader semantics, plain language, readable timestamps and low-bandwidth operation.
- Provider neutral: email, push, SMS and in-app channels are adapters, not business logic.
- No surprise publishing: notifications about drafts or proposed public posts must never imply that content has been published.

## 3. Separate three concepts

1. **Domain event:** a trusted system fact, such as a lesson booking being confirmed, a plan being returned for revision, or an administrator changing a role.
2. **Notification:** a policy-approved message intended for one or more recipients because of that event.
3. **Activity record:** an in-app history item describing a meaningful action in a workspace. Not every activity should generate a notification, and not every notification needs to become a permanent activity item.

Do not let a browser client directly declare privileged events such as payment completion, tutor verification, role changes or safeguarding resolution. The authoritative server-side workflow must emit them after validation.

## 4. Logical architecture

- **Domain modules** emit versioned events after successful transactions.
- **Transactional outbox** stores the event in the same database transaction as the domain change, preventing the change from succeeding while its event is silently lost.
- **Event dispatcher** reads pending outbox rows and routes events to policy handlers.
- **Policy and audience resolver** determines recipients, workspace scope, severity, allowed channels, consent/mandatory rules and expiry.
- **Notification store** persists recipient-specific notification state and safe payload.
- **Delivery workers** send through in-app, email, push or SMS adapters, with provider response tracking.
- **Activity service** records authorized workspace activity separately from user notification preferences.
- **Preference service** stores per-user and optional workspace-level settings.
- **Audit and observability** capture critical administrative changes, delivery outcomes and operational failures without logging message secrets or learner content.

A provider outage must not roll back an already committed lesson, booking or school action. Durable pending delivery should be retried independently.

## 5. Proposed data domains

These are conceptual entities, not approved database migrations.

- `domain_events`: event ID, event type, schema version, aggregate type/ID, workspace ID, actor ID, occurred-at time, minimal metadata and correlation ID.
- `event_outbox`: event ID, payload reference, created-at, attempts, next-attempt, processed-at and failure classification.
- `notifications`: notification ID, recipient ID, workspace ID, category, severity, localization key, safe variables, resource type/ID, created-at, expires-at and read-at.
- `notification_deliveries`: notification ID, channel, provider, status, attempt count, provider reference, sent-at, delivered-at and safe error code.
- `notification_preferences`: user ID, category, channel, enabled state, digest mode, quiet-hour settings and timezone.
- `activity_entries`: activity ID, workspace ID, actor ID, action key, resource reference, visibility policy and timestamp.
- `notification_deduplication`: recipient, event/idempotency key, channel and deduplication window.
- `notification_templates`: localization key, language, version, approved text and variable schema.
- `notification_audit`: restricted record of policy overrides, administrative actions and critical delivery state changes.

Use opaque IDs, foreign keys, indexes for recipient/time/unread queries, retention policies and strict row-level/server-side authorization. Never store full private documents, message transcripts, medical details, child-sensitive information, payment credentials or authentication secrets in notification payloads.

## 6. Event and notification lifecycle

1. A domain transaction commits and writes an outbox event.
2. Dispatcher validates the event schema and idempotency key.
3. Audience resolver calculates authorized recipients from current memberships and policy.
4. Policy engine selects category, severity, localization and allowed channels.
5. Notification is persisted before external delivery is attempted.
6. Delivery adapter sends and records provider status.
7. Retry transient errors with bounded exponential backoff and jitter; classify permanent errors and move exhausted events to a restricted dead-letter queue.
8. Recipient can read, dismiss or follow the authorized resource.
9. Expired notifications are hidden or archived according to retention policy; audit records follow separate retention rules.

Delivery is at-least-once, not exactly-once. Use idempotency keys and deduplication to prevent repeated user-visible messages where possible. Provider delivery receipts are not proof that a person read or understood a notice.

## 7. Categories and severity

- **Critical security:** account compromise indicators, security policy changes and high-risk access events. Use verified channels and clear recovery guidance.
- **Safeguarding:** reports, urgent safety workflows and authorized escalation. Restrict audience and payload; do not expose report details on lock screens or shared devices.
- **Operational:** schedule changes, substitute requests, lesson booking changes, task assignments and service interruptions.
- **Learning and teaching:** review feedback, plan collaboration, assessment workflow and professional-learning reminders.
- **Community:** approved announcements, events, challenges and optional group activity.
- **Product:** onboarding, feature tips and optional service updates. Never disguise marketing as a required school or safety notice.

Severity is policy-defined, not selected freely by a client. Critical notices should be rare, explain the required action, and have an escalation path.

## 8. Audience and authorization rules

- Resolve recipients from server-side membership, booking participants, assigned staff or explicit subscriptions.
- Re-check access when opening the linked resource; a notification does not grant access.
- When a person leaves a school or project, revoke future audience eligibility and review retained activity visibility.
- Parents/guardians receive only notices for learners they are currently authorized to represent.
- Students/minors receive age-appropriate notices under school and guardian policy; avoid direct private tutor messaging notifications outside the safeguarded workflow.
- Tutor notifications must not reveal another family's identity, contact information or booking details.
- Admin-wide broadcasts require scoped permissions, preview, audience count and an auditable confirmation step.
- Avoid exposing recipient lists to other recipients.

## 9. Preferences, quiet hours and localization

- Let users choose optional categories and channels independently.
- Support immediate, daily digest and weekly digest where appropriate.
- Store an explicit IANA timezone per user; do not assume a single school or country timezone.
- Quiet hours apply to non-critical notices and must handle daylight-saving changes.
- Critical security or safeguarding notices follow documented mandatory rules and escalation policies.
- Localize templates using versioned language keys; fall back safely to the user's chosen secondary language, then a platform default.
- Keep dates, times, numerals and names culturally appropriate; preserve the original event timestamp and render localized display time.
- Provide accessible plain-text alternatives and avoid color-only severity indicators.

## 10. Child safety and sensitive notifications

- Never put a child's full name, exact location, private message, assessment details, health information, safeguarding allegation or identity document in an email subject, SMS or push preview.
- Use generic text such as "There is an update in your school workspace" with a secure sign-in link.
- Do not send direct messages between minors and tutors unless a separately approved, supervised communication policy permits it.
- Safeguarding reports must use a restricted workflow, not a general notification broadcast.
- Minimize lock-screen previews on shared family devices.
- Obtain and record required guardian consent and jurisdiction-specific lawful basis before enabling channels for minors.
- Define retention, deletion, export and legal-hold rules by data class and jurisdiction.

## 11. Reliability, security and abuse prevention

- Use server-side authorization and tenant isolation for every read and write.
- Validate event schemas, template variables, URLs and recipient counts.
- Prevent open redirects and unsafe deep links; link only to SEM-controlled routes.
- Rate-limit user-generated announcements and high-volume event sources.
- Apply anti-spam controls and suppress loops where a notification causes another notification.
- Encrypt data in transit and at rest; restrict provider credentials to delivery workers.
- Keep secrets out of logs; redact provider errors and payload variables.
- Monitor queue depth, oldest pending event, retry rate, delivery latency, provider errors, duplicate suppression and dead-letter volume.
- Provide an operator runbook for provider outage, queue backlog, accidental broadcast and suspected data leakage.
- Test tenant isolation, role changes, revoked memberships, duplicate events, retries, expired links, timezone boundaries and accessibility.

## 12. MVP recommendation

Start with in-app notifications and an activity centre for one teacher-first workflow, then add email after consent, templates and delivery monitoring are tested.

MVP scope:
- Versioned event contract and transactional outbox.
- Recipient-scoped in-app notification list, unread count, mark-read and deep link.
- Minimal activity history for the same workflow.
- Basic category preferences and digest controls.
- English, Afaan Oromoo and Amharic template support with a safe fallback; add Tigrigna before relevant rollout.
- Idempotency, retry state, expiry, audit and basic operational metrics.
- Admin preview and confirmation for workspace announcements.

Defer until validated:
- SMS and mobile push at scale.
- Complex cross-school social feeds.
- AI-generated notification copy.
- Behavioral targeting, engagement scoring and advertising.
- Automated escalation across countries without approved local policies.

## 13. Acceptance tests and release gates

- A user in School A cannot list or open notifications for School B by changing an ID.
- A guardian sees only learners they are currently authorized to represent.
- A tutor cannot infer another family's identity from a notification or delivery receipt.
- Duplicate domain events do not create duplicate user-visible notifications.
- A transient provider outage leaves the domain action committed and the notification safely queued.
- Permanent provider failures become observable without leaking sensitive payloads.
- Quiet hours use the recipient's timezone and do not suppress mandatory critical notices.
- Revoked membership blocks resource access even when an old notification link is opened.
- Lock-screen previews and email subjects contain no sensitive learner or safeguarding content.
- Keyboard and screen-reader users can identify unread state, severity, timestamp and action.
- Language fallback is deterministic and template variables are safely escaped.
- Admin broadcasts show intended audience and require an authorized confirmation.

## 14. Decisions required before implementation

- Which teacher-first workflow should be the first event source?
- Which channels are supported in the pilot country and what consent is required?
- Who can send school-wide announcements and approve urgent notices?
- What are the retention periods for notifications, activity entries, delivery logs and audit records?
- Which safeguarding notices require immediate escalation and which local authority owns the policy?
- Which provider(s) meet cost, privacy, deliverability and regional availability requirements?
- What is the approved timezone and language fallback behavior for each user/workspace?

## 15. Implementation status

Proposed architecture only. No notification schema, migration, API, queue, email/SMS/push integration, UI or production behavior has been created by this document. Inspect the current repository and data model before implementation; prefer a small teacher-first vertical slice, feature flags, tests and reversible migrations.
