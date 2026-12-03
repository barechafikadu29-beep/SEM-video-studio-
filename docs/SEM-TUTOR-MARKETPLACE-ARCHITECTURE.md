# SEM Tutor Marketplace — Architecture and Delivery Plan

**Document version:** 0.1  
**Status:** Approved for architectural planning; implementation not started  
**Planning date:** 2026-12-03  
**Repository:** `barechafikadu29-beep/SEM-video-studio-`  
**Planning branch:** `sem-tutor-marketplace-architecture`  
**Parent architecture:** [SEM Master Platform Architecture](SEM-MASTER-ARCHITECTURE.md)

## 1. Product purpose

SEM Tutor Marketplace connects families and adult learners with reviewed tutors for online, in-person and hybrid learning. It creates a professional opportunity for teachers while helping families find appropriate learning support.

It is a dedicated service within the wider **Teacher Network**, not a replacement for the Intelligent Teaching Assistant, School Experience Hub or School Management modules.

The marketplace must remain modular. A person has one SEM identity and may hold multiple separately scoped roles (for example teacher, tutor, parent/guardian or school staff). Becoming a tutor must not grant access to school records, learner records or another workspace.

## 2. Product principles

- Teacher-respecting: present experience, qualifications, teaching approach and evidence without reducing teacher quality to a single score.
- Family-centred: guardians control child accounts, requests, payments and communications for minors.
- Child-safe by default: safeguarding, consent, reporting, moderation and privacy are core requirements.
- Verify before trust claims: badges must correspond to recorded checks, scope, reviewer and expiry; never imply a background check was completed when it was not.
- Privacy by design: private CVs, identity evidence, contact details, child data and private messages are never public profile assets.
- Accessible and low-bandwidth: responsive layouts, compressed media, clear loading/error/empty states and support for low-end Android devices.
- Local flexibility: multilingual profiles, curriculum/grade mappings, currencies, time zones, online/in-person/hybrid modes and country-specific policy.
- Human oversight: ranking is explainable and adjustable; admin decisions and financial adjustments are audited.
- Reversible delivery: isolated feature branch, versioned migrations, tests, backups and staged rollout.

## 3. Existing foundation and constraints

The 2026-12-03 prototype review describes the current visible SEM Studio as a browser-based HTML/JavaScript workspace using Supabase email/password authentication and the Supabase JavaScript client. Existing synchronized records include `sem_scripts`, `sem_content_plans` and `sem_media_assets`; the inspected tables have RLS and user-ownership policies.

The current prototype review explicitly states:
- Actual media-file upload/storage is not implemented.
- No tutor profiles, family/learner profiles, tutor search, bookings, payments or tutor approval workflow were found in the reviewed application.
- The visible prototype is not a complete production backend.
- The review's RLS checks are not a full security audit.

Therefore:
1. Reuse the existing SEM identity only after inspecting the live schema, auth configuration, policies and deployment.
2. Do not assume that current user-owned RLS policies are sufficient for family/tutor/admin relationships.
3. Do not put service-role credentials or privileged admin operations in browser code.
4. Introduce server-side authorization for privileged workflows. Select an Edge Function or other trusted server component only after inspecting the current deployment and available runtime.
5. Do not create production tables, buckets, policies, payment accounts or deploy this module as part of this planning change.

## 4. User roles and authorization boundaries

Use explicit, scoped memberships/role assignments rather than trusting a role string supplied by a client.

### Tutor
- Create and edit own professional profile.
- Manage own subjects, levels, languages, rates, lesson modes and availability.
- Upload and replace own application documents through a private upload flow.
- Submit profile for review and respond to permitted lesson requests.
- View only own bookings, messages, lesson records, earnings and payout history.
- Cannot approve own profile, verify own documents, change payment confirmation, issue refunds or view another tutor's private records.

### Parent or guardian
- Create a family workspace and manage its members.
- Create and manage learner profiles for children under their guardianship.
- Search approved tutors, save shortlists and submit requests.
- Control child communications and lesson bookings.
- Make payments and view family booking/payment history.
- Submit reviews only for eligible completed bookings.
- Cannot view private tutor documents or other families' learner information.

### Student / learner
- A learner profile is not automatically an independently authenticated account.
- Where age, local law and product design permit, a learner may receive a restricted account linked to a verified guardian.
- Can view only permitted lessons, materials and schedule.
- Cannot manage payments, guardian settings, private documents or adult-only communications.

### Marketplace administrator / reviewer
- Access only through a protected server-authorized admin role.
- Review tutor applications and private verification evidence.
- Approve, reject, request changes, suspend or reinstate with reason and audit event.
- Moderate reports/reviews and manage disputes/refunds only under separately authorized permissions.
- Sensitive document access must be logged and restricted to designated reviewers.

### Platform operator
- Manage platform configuration and operational support without default access to private child content or identity evidence.
- Break-glass access, if ever introduced, requires reason, time limit, audit and post-event review.

## 5. Proposed data model

Names below are logical proposals, not existing tables. Confirm naming conventions and existing auth relationships before migration. Prefer UUID primary keys, UTC timestamps, explicit status enums/check constraints, foreign keys, indexes and soft archival where appropriate.

### Identity and family
- `marketplace_memberships`: user_id, role, scope_type, scope_id, status, created_at. Unique active membership constraints.
- `family_accounts`: id, owner_user_id, display_name, country_code, default_currency, timezone, status, created_at, updated_at.
- `family_guardians`: family_id, user_id, relationship_label, consent_authority, status, created_at.
- `learner_profiles`: id, family_id, display_name, birth_year or age_band (collect the minimum needed), year_group, curriculum_id, language_preferences, learning_goals, accessibility_notes only when necessary and protected, status, created_at, updated_at.
- `guardian_consents`: family_id, learner_id, consent_type, policy_version, granted_by, granted_at, withdrawn_at, evidence_reference. Do not store unnecessary identity data.

### Tutor and verification
- `tutor_profiles`: id, user_id, headline, biography, profile_photo_path, location_label, country_code, timezone, teaching_modes, years_experience, teaching_philosophy, rate_currency, hourly_rate_minor, trial_rate_minor, accepted_durations, completeness_state, application_status, public_status, created_at, updated_at.
- `tutor_subjects`: tutor_id, subject_id, curriculum_id, level_ids, skill_tags.
- `tutor_qualifications`: tutor_id, qualification_type, institution, award, year, public_summary, verification_status.
- `tutor_documents`: tutor_id, document_type, private_storage_path, original_filename, detected_mime, size_bytes, checksum, scan_status, review_status, uploaded_at, retention_until. Never expose raw storage paths publicly.
- `tutor_demo_videos`: tutor_id, provider, private_or_review_path, hosted_url (validated allow-list), duration_seconds, size_bytes, processing_status, moderation_status.
- `tutor_availability_rules`: tutor_id, weekday, local_start_time, local_end_time, timezone, effective_from, effective_until, active.
- `tutor_availability_exceptions`: tutor_id, starts_at_utc, ends_at_utc, exception_type, reason.
- `tutor_verification_records`: tutor_id, verification_type, status, reviewer_id, evidence_document_id, checked_at, expires_at, notes_private.
- `tutor_profile_reviews`: tutor_id, reviewer_id, decision, reason_code, feedback_private, created_at.

### Discovery and communication
- `tutor_requests`: family_id, learner_id, subject_id, level_id, learning_goals, preferred_modes, preferred_languages, budget_min_minor, budget_max_minor, currency, preferred_schedule, status, created_at.
- `tutor_shortlists`: family_id, tutor_id, created_at; unique family/tutor.
- `conversations`: id, family_id, tutor_id, booking_id nullable, status, created_at.
- `conversation_participants`: conversation_id, user_id, participant_role, guardian_visible.
- `messages`: conversation_id, sender_user_id, message_type, body, attachment_reference, moderation_status, created_at, edited_at.
- `user_reports`: reporter_user_id, reported_user_id, conversation_id nullable, message_id nullable, booking_id nullable, category, description, status, assigned_admin_id, created_at.
- Message retention, attachment rules, guardian visibility and reporting escalation require safeguarding policy approval before release.

### Booking and finance
- `bookings`: id, family_id, learner_id, tutor_id, requested_start_utc, requested_end_utc, family_timezone, tutor_timezone, lesson_mode, location_or_join_instructions_private, currency, price_minor, status, cancellation_reason, created_at, updated_at.
- `booking_events`: booking_id, actor_user_id, event_type, previous_status, new_status, metadata_minimized, created_at.
- `lessons`: booking_id, started_at, ended_at, attendance_state, completion_state, tutor_notes_private, family_feedback_prompted_at.
- `payments`: booking_id, payer_user_id, provider, provider_reference, amount_minor, currency, status, confirmed_by, confirmed_at, created_at.
- `platform_fees`: booking_id, rate_basis_points, amount_minor, currency, calculation_version.
- `tutor_ledger_entries`: tutor_id, booking_id, entry_type, amount_minor, currency, available_at, created_at.
- `payouts`: tutor_id, amount_minor, currency, payout_method_reference, status, requested_at, approved_at, paid_at, external_reference.
- `refunds`: payment_id, amount_minor, currency, reason_code, status, requested_by, approved_by, provider_reference, created_at.
- `reviews`: booking_id, family_id, tutor_id, rating, review_text, moderation_status, created_at. Enforce one eligible review per completed booking.

### Governance
- `marketplace_admin_audit_logs`: actor_user_id, action, target_type, target_id, reason_code, safe_metadata, created_at.
- `marketplace_disputes`: booking_id, opened_by, category, description, status, assigned_admin_id, resolution, created_at, resolved_at.
- `marketplace_policy_versions`: policy_type, version, effective_at, content_reference.

Use integer minor currency units (not floating-point) and ISO currency codes. Store instants in UTC; retain the relevant IANA timezone for display and recurrence rules.

## 6. Status lifecycle

Suggested initial enums:

- Tutor application: `draft`, `submitted`, `needs_changes`, `approved`, `rejected`, `suspended`, `withdrawn`.
- Verification: `not_submitted`, `pending`, `in_review`, `verified`, `rejected`, `expired`.
- Public profile: `hidden`, `listed`, `paused`, `removed`.
- Tutor request: `draft`, `submitted`, `matching`, `closed`, `cancelled`.
- Booking: `requested`, `accepted_pending_payment`, `alternative_proposed`, `confirmed`, `declined`, `cancelled`, `completed`, `no_show`, `disputed`.
- Payment: `unpaid`, `awaiting_manual_confirmation`, `confirmed`, `failed`, `refunded_partial`, `refunded_full`.
- Payout: `not_eligible`, `pending`, `approved`, `processing`, `paid`, `failed`, `reversed`.
- Report/dispute: `open`, `triaged`, `investigating`, `resolved`, `dismissed`, `escalated`.

Transitions must be enforced server-side. Record actor, time and reason for consequential transitions.

## 7. Search and matching

MVP filters:
- Subject and curriculum/level.
- Approved and currently listed status.
- Online, in-person or hybrid mode and service area.
- Language.
- Price range and currency.
- Requested time windows and accepted lesson duration.
- Verification state and rating (where eligible reviews exist).

Use indexed relational filters first. Add full-text search for headline/biography/skills only after language-specific search behavior is tested. Do not expose private documents or learner data to search.

Initial ranking should be explainable: show which selected criteria match, allow families to change sort order, and do not hide tutors solely because they have few reviews. Verification badges must be independent facts, not a composite quality score. Avoid discriminatory or sensitive-attribute ranking.

Availability search is advisory; the booking creation transaction must re-check the slot and prevent overlaps on the server/database. Recurring bookings must reserve each occurrence transactionally or clearly report partial failures.

## 8. Upload and media security

- CV: PDF only for MVP, size limit set by measured storage and scanning capacity; validate extension, MIME signature and parseability; reject malformed or encrypted files unless explicitly supported.
- Demo video: MVP may accept a validated hosted link to an allow-listed provider, or a private upload only after storage, transcoding/metadata and moderation are implemented. Set duration and size limits from infrastructure capacity.
- Identity and qualification evidence: private bucket, strict path ownership, short-lived signed links, no public URLs, admin access logging, retention and deletion policy.
- Scan uploads for malware where feasible; quarantine until checks finish. Never treat client-supplied MIME or filename as proof of file type.
- Protect against oversized files, decompression bombs, malicious PDFs, unsafe links, SSRF, HTML/script payloads, and storage path traversal.
- Do not publish CVs, identity documents, phone numbers, email addresses, home addresses or child information.
- Avoid collecting a child's exact birth date or sensitive health information unless strictly necessary and legally justified.

## 9. Safeguarding and family communications

Before any pilot involving minors:
- Define pilot jurisdictions and obtain local legal/privacy/child-protection review.
- Require guardian control and documented consent for minor learner profiles and bookings.
- Define minimum age rules and restricted student account capabilities.
- Keep parent/guardian included in or able to supervise communications involving minors.
- Block sharing of personal contact details and off-platform solicitation where required by policy; provide report/block/escalation flows.
- Establish response times, emergency escalation, evidence retention, staff training and incident procedures.
- Define safe in-person lesson arrangements, guardian presence/visibility and location-sharing boundaries.
- Provide accessible privacy notices and withdrawal/deletion processes.
- Do not claim that a background check is universally available or equivalent across countries.

## 10. Booking and manual-payment MVP

MVP payment is manual confirmation, not an unverified payment gateway integration:
1. Tutor proposes/accepts a slot; parent confirms.
2. Booking enters `awaiting_manual_confirmation`.
3. Parent receives approved payment instructions for the selected pilot country.
4. A designated finance/admin reviewer verifies payment evidence through the provider or bank statement; screenshots alone are not conclusive proof.
5. Authorized reviewer records confirmation and reference; system writes an immutable audit event.
6. Booking becomes confirmed only after server-side confirmation.
7. Lesson attendance/completion is recorded.
8. Earnings become eligible according to the published cancellation/dispute rules.
9. Payouts are recorded and reconciled manually during pilot.

Do not collect card numbers, wallet PINs, passwords or OTPs. Never ask families to send payment credentials in chat. Manual confirmation must not be performed by the tutor who receives the payout.

Automated payments, escrow-like holding, commissions, refunds and tutor payouts require provider eligibility, merchant onboarding, webhook verification, reconciliation, tax/accounting review and country-specific legal approval. Investigate Ethiopian providers and mobile-money options only after confirming target country, business registration and settlement requirements.

## 11. MVP scope and exclusions

### Include
1. Tutor registration using existing SEM authentication, scoped tutor role and profile draft.
2. Profile completion, subjects/levels/languages/modes/rates and availability.
3. Private CV upload and hosted demo-video link, subject to security readiness.
4. Tutor submission and admin review/approval queue.
5. Search of approved/listed tutors with filters and pagination.
6. Family workspace and guardian-managed learner profiles.
7. Tutor request, shortlist and comparison.
8. Safeguarded family-visible messaging.
9. Booking requests, accept/decline/alternative time and overlap prevention.
10. Manual payment confirmation with audit trail.
11. Lesson completion and verified reviews.
12. Reports, admin audit history and basic operational analytics.

### Defer
- Integrated video calling and live classroom.
- Automated payments, commissions and provider payouts.
- AI tutor matching and automated candidate scoring.
- Native Android/iOS applications.
- Public tutor CV downloads.
- Open direct messaging between minors and tutors.
- International multi-provider payouts until legal, financial and operational checks pass.

## 12. Proposed implementation sequence

**Stage 0 — Discovery and safety decisions**
- Inspect actual Supabase schema, migrations, auth settings, current RLS, storage buckets, Edge Functions and deployment.
- Confirm target pilot country, age rules, guardian consent, admin reviewers, retention, dispute and refund policies.
- Confirm whether the current frontend prototype will be extended or whether an established app framework is already in the repository.
- Produce a data-flow and threat model.

**Stage 1 — Foundation**
- Add reversible schema migrations on a non-production branch/project.
- Define scoped roles, family membership and admin authorization.
- Create private storage policies and audit logging.
- Add server-side authorization and test fixtures.

**Stage 2 — Tutor onboarding**
- Build profile draft, CV/demo handling, preview, submission and admin decisions.
- Add tests for ownership, file validation, private document access and approval transitions.

**Stage 3 — Family discovery**
- Build guardian/family and learner setup, tutor filters, shortlist, comparison and request form.
- Test tenant isolation and child privacy.

**Stage 4 — Messaging and booking**
- Build safeguarded conversation flow, availability, conflict-safe booking and notification integration.
- Test race conditions, timezone boundaries, cancellation and reports.

**Stage 5 — Manual finance and reviews**
- Add payment confirmation, ledger/payout records, lesson completion, verified reviews and dispute queue.
- Reconcile test cases end-to-end before pilot.

**Stage 6 — Controlled pilot**
- Use synthetic data first, then a small invited adult/tutor and family cohort after policy approval.
- Monitor safeguarding reports, failed bookings, payment reconciliation, accessibility and low-bandwidth performance.
- Expand only after sign-off.

## 13. Test and release gates

Required automated tests:
- Registration, role assignment and account switching.
- Tutor profile ownership and private draft visibility.
- Upload size/type/signature validation and quarantine.
- Admin-only document access and audit trail.
- Approval/rejection/request-changes/suspension transitions.
- Search never returns unapproved or suspended profiles.
- Family and learner tenant isolation.
- Guardian consent and restricted learner access.
- Message participant authorization and reporting.
- Timezone conversion, daylight-saving boundaries and booking overlap races.
- Payment confirmation role restrictions, duplicate confirmation prevention and audit events.
- Completion-only reviews, one review per booking and moderation.
- Accessibility, keyboard navigation, narrow-screen and low-bandwidth behavior.

Release gates:
- No unresolved critical/high security findings.
- RLS and server authorization tested with multiple unrelated test accounts.
- Private storage access tests pass.
- Database backup and migration rollback tested.
- Payment and safeguarding policies approved for pilot jurisdiction.
- Admin operating procedures and incident escalation ready.
- No production deployment until explicitly approved.

## 14. Decisions still required

These are planning dependencies, not blockers to documenting the architecture:
1. Pilot country and first service area (Ethiopia-first is a candidate, not yet a confirmed operating decision).
2. Minimum age and guardian-consent policy for learners.
3. Whether the MVP uses hosted demo links only or supports video uploads after secure storage is ready.
4. Manual payment instructions and authorized finance reviewers for the pilot.
5. Payment provider and merchant/payout eligibility.
6. Platform commission, cancellation, no-show, refund and payout rules.
7. Admin reviewer roles and support/escalation service levels.
8. Branding, profile presentation and final UI design tokens.

## 15. Status and non-goals

This document is an architecture proposal. No marketplace schema, storage bucket, route, frontend page, payment integration or production feature is created by this planning document. It does not authorize production migrations, real-user uploads, public listings, payment collection or deployment.

The marketplace is a proposed extension of the SEM Teacher Network. Keep its implementation isolated from the existing teacher-template portability pull request. Update the master architecture only after the proposal is reviewed and the implementation sequence is accepted.
