# SEM Identity, Workspace and Access-Control Architecture

**Document version:** 0.1  
**Status:** Architecture proposal — not implemented  
**Baseline:** SEM master architecture v0.1 and the SEM Studio prototype review dated 2026-12-03

## 1. Purpose

Define a reusable identity and authorization foundation for SEM's future product divisions. The same person may teach at more than one school, tutor independently, participate in professional communities, organize a competition, or use SEM personally. Access must follow the person's current role and relationship to each workspace—not merely the fact that the person has a SEM account.

This document is a design proposal. It does not create database tables, policies, routes, user accounts, storage buckets or production behavior.

## 2. Non-negotiable principles

1. **One human identity, many scoped relationships.** A person should not need a separate login for every school, project or SEM product.
2. **Default deny.** Access is denied unless a specific, current permission grants it.
3. **Workspace isolation.** School A must not see School B's private records. A personal workspace must not silently become an institutional workspace.
4. **Role is contextual.** Being a teacher in one school does not make someone a teacher, administrator or guardian in another workspace.
5. **Server-enforced authorization.** Hiding a button or page is not a security boundary. Every read, write, export, upload, invitation and privileged action must be authorized by a trusted server-side control.
6. **Least privilege and separation of duties.** Users receive only the access needed for their task. Sensitive review, finance, safeguarding and platform operations should not be concentrated in one role by default.
7. **Child-centred privacy.** Learner accounts, guardian relationships, communications and records require additional safeguards, consent and jurisdiction-aware policy.
8. **Revocation must work promptly.** Removing a membership, role or consent must stop future access, including access through cached sessions, signed links and background jobs.
9. **Traceability without surveillance.** Record security-relevant actions and administrative changes, but do not collect unnecessary personal activity data.
10. **Portable and localized.** The model must support multiple countries, languages, curricula, legal entities and time zones without assuming one national identity system.

## 3. Conceptual model

Keep these concepts distinct:

- **Authentication identity:** the account that proves control of a sign-in method.
- **Person profile:** minimal personal information and preferences. Avoid treating an email address as a permanent person identifier.
- **Workspace:** a security and ownership boundary, such as a personal workspace, school, organization, project, tutoring family space or competition.
- **Membership:** a time-bounded relationship between a person and a workspace.
- **Role assignment:** a role granted to a membership, with scope and validity dates.
- **Permission:** a specific allowed action on a resource or resource class.
- **Relationship:** a verified or consented link such as guardian-to-learner, tutor-to-booking, or judge-to-competition.
- **Resource ownership:** the workspace or person that owns a record and controls its lifecycle.
- **Delegation:** narrowly scoped authority granted to another person for a defined task and duration.

Do not encode every product role as a global account flag. A global `is_admin` or `is_teacher` flag is not sufficient for tenant authorization.

## 4. Workspace types and boundaries

| Workspace type | Typical owner | Example records |
|---|---|---|
| Personal | Individual | Personal drafts, preferences, private templates |
| School / organization | Legal or approved organization | Staff, classes, school calendar, approved resources |
| Family | Parent / guardian or authorized adult | Learner profiles, tutoring requests, guardian permissions |
| Tutor | Tutor, subject to platform rules | Public profile, qualifications, availability |
| Competition | Authorized organizer | Rules, entries, judges, results |
| SEM platform operations | SEM operator | Global configuration, abuse reports, security operations |

A resource must have one authoritative owner scope. Sharing is an explicit grant, not a side effect of copying a URL or knowing a record ID.

A user who belongs to several schools must choose or be explicitly operating within the relevant workspace. APIs must derive and validate the active workspace from trusted session context and membership records; they must not trust an arbitrary client-supplied workspace ID.

## 5. Role and permission model

Use roles as manageable bundles of permissions, with explicit scope. The following are candidate role families, not a final fixed list:

- Platform: Platform Security Administrator, Support Agent, Trust and Safeguarding Reviewer.
- Organization: Organization Owner, School Administrator, Director, Department Head, Finance Officer.
- Education: Teacher, Assistant, Student/Learner, Parent/Guardian.
- Network: Tutor, Tutor Reviewer, Booking Coordinator.
- Competition: Organizer, Judge, Sponsor/Partner.
- Personal: Workspace Owner, Collaborator.

Define permissions as actions such as:

- `workspace.view`, `workspace.manage`, `membership.invite`, `membership.revoke`
- `role.assign`, `role.revoke`
- `resource.create`, `resource.read`, `resource.update`, `resource.archive`, `resource.export`
- `learner.record.read`, `learner.record.update`, `guardian.consent.manage`
- `tutor.profile.review`, `booking.manage`, `payment.reconcile`, `payout.approve`
- `safeguarding.report.read`, `safeguarding.case.assign`
- `platform.security.manage`, `audit.read`

For each permission, document the allowed resource scope, required relationship, applicable conditions and whether the action requires stronger authentication or a second approver.

### 5.1 Role assignment controls

- Only an authorized workspace owner or administrator can invite members or grant workspace roles.
- A person cannot grant themselves a role or expand their own permissions.
- High-impact roles require explicit approval, reason capture and an audit event.
- Role grants should have a start date, optional expiry and clear revocation behavior.
- Invitations should be single-use, time-limited, bound to the intended recipient and safe to resend or revoke.
- Avoid automatic role elevation based solely on email domain, school name, job title or user-submitted claims.
- Global platform access must be separate from ordinary school administration and should be rare, monitored and time-limited where possible.

## 6. Authorization decision

For every request, the trusted backend should evaluate:

1. Is the session authenticated and valid?
2. Is the account active and not blocked?
3. Does the resource exist and have a known owner scope?
4. Is the requester a current member of that scope?
5. Does the membership have the required permission?
6. Is any required relationship valid (for example, guardian-to-learner or tutor-to-booking)?
7. Are consent, age, safeguarding, status, time and policy conditions satisfied?
8. Is the action allowed in the current workflow state?
9. Does this action require re-authentication, a second approver or an audit reason?

Return the minimum data necessary. Prefer a generic denial response where detailed errors would reveal whether another tenant's record exists.

## 7. Data classification and default access

| Data class | Examples | Default access |
|---|---|---|
| Public | Approved tutor listing, published learning resource | Public only after explicit publication review |
| Personal | User profile, personal drafts, preferences | Owner only |
| Workspace internal | Staff lists, planning documents, internal calendar | Authorized workspace members |
| Confidential education | Learner progress, assessment, attendance, support notes | Specifically authorized education staff and authorized guardians, subject to law and policy |
| Child-sensitive | Direct messages, safeguarding reports, identity details, health/support information | Strictly limited named roles and approved purposes |
| Financial | Invoices, payment reconciliation, payout details | Authorized finance roles; separation of duties |
| Security-critical | Credentials, tokens, audit/security events | Restricted platform security personnel and services |

Never expose private identity documents, CV attachments, child records, private messages, payment credentials or safeguarding reports through public URLs. Public profiles must use an explicit allowlist of fields.

## 8. Product-specific boundaries

### 8.1 Intelligent Teaching Assistant and teacher templates

- Personal templates belong to the teacher's personal workspace by default.
- School templates belong to the school workspace and require an authorized school role to publish or change.
- A teacher's personal drafts must not become visible to school administrators unless the teacher explicitly shares them or a clearly disclosed school policy applies.
- A plan should retain the template version used to create it.
- Exports must apply the same access checks as on-screen viewing.

### 8.2 School Experience Hub and School Management

- Staff, classes, learner groups, calendars and school records are scoped to one organization.
- Membership in one school does not imply membership in another school in the same network.
- A school director should not automatically receive access to every confidential learner support record; use purpose-specific permissions.
- Cross-school reports should be aggregated or explicitly authorized and should avoid unnecessary learner-identifying data.

### 8.3 Teacher Network and Tutor Marketplace

- A tutor's public listing is separate from private qualifications, identity documents, vetting results and internal reviewer notes.
- Families see only the tutor information approved for discovery.
- A tutor sees only the learner and booking information needed for an accepted tutoring relationship.
- Guardian control and consent are required where learners are minors, according to the pilot jurisdiction's law and safeguarding policy.
- A tutor must not be able to approve their own verification, reconcile their own payment or approve their own payout.
- Booking access should be limited to participants and authorized support/finance roles for a defined purpose.

### 8.4 Virtual Classroom

- Room membership, participant roles, chat, files, recordings, attendance and moderation actions must be scoped to a specific class/session.
- A session link is not a substitute for authorization.
- Recording, transcription and external sharing require explicit policy, notice and consent.
- Moderators should have only the powers needed for the session and their actions should be auditable.

### 8.5 Challenge & Rewards

- Entries and learner details are visible only to the entrant, authorized guardian where applicable, assigned judges and authorized organizers as needed.
- Judges should see only information needed to score entries; use anonymization where feasible.
- Sponsors receive only agreed, consented and minimized reporting—not automatic access to entrant profiles.
- Conflict-of-interest declarations and judge assignment restrictions should be enforced.

### 8.6 Media Studio and publishing

- Draft scripts, uploaded media and private portraits remain private to their owner/workspace.
- Approval to create content is not approval to publish it.
- Publishing requires a separate permission, destination authorization, preview and explicit human confirmation.
- Social platform tokens and media storage credentials must remain server-side and be scoped to the minimum required permissions.

## 9. Supabase and database enforcement guidance

The existing prototype review found owner-scoped Row Level Security on four inspected tables. That is a positive baseline only; it is not evidence that a future multi-tenant model is already implemented or that the entire project has passed a security audit.

Before adding multi-workspace records:

- Define an authoritative ownership column or relationship for each table.
- Use Row Level Security on every table exposed to client roles.
- Write policies that validate both resource workspace and active membership/permission, not just `auth.uid() = user_id`.
- Keep service-role credentials and privileged operations on trusted server infrastructure only.
- Do not rely on client-side filtering, hidden navigation, UUID secrecy or a client-supplied `workspace_id`.
- Use narrowly scoped database functions for privileged workflows; validate inputs and actor permissions inside the function.
- Avoid recursive policy designs and ambiguous ownership joins. Document and test the policy evaluation path.
- Add indexes for membership and ownership lookups after measuring query plans.
- Keep migrations additive and reversible where possible. Back up and test restore before any production migration.

Do not replace the current per-user ownership model with a multi-tenant schema until the resource inventory, migration plan, backup and recovery procedure, and two-tenant test suite are ready.

## 10. Audit, revocation and operational controls

Audit at least:

- Membership invitations, acceptance, role grants, role changes and revocation.
- Access to especially sensitive records where justified by policy.
- Exports, downloads, sharing, publication and administrative overrides.
- Finance reconciliation, refunds and payout approvals.
- Safeguarding report access and case assignment.
- Security configuration changes and privileged support access.

Each event should record actor, action, resource type and ID, workspace, timestamp, outcome, reason where appropriate, and correlation/request ID. Do not copy full sensitive record contents, passwords, access tokens or unnecessary child data into logs.

Revocation must invalidate active sessions or authorization caches within a defined short service-level target. Expire signed download links, stop queued jobs where possible, and re-check permissions when background jobs execute—not only when they are queued.

Define retention periods, deletion exceptions, legal holds, incident response, breach notification and access-review schedules before launch in each jurisdiction.

## 11. Threats and required mitigations

| Threat | Required mitigation |
|---|---|
| Cross-school data exposure | Tenant-scoped RLS, backend checks, automated two-tenant negative tests |
| Privilege escalation | No self-grant, scoped roles, approval for sensitive roles, audit |
| Stolen invitation | Short expiry, recipient binding, single-use token, revocation |
| Shared-device account leakage | Account-scoped local storage, sign-out cleanup, session isolation tests |
| Public/private file confusion | Private buckets, signed short-lived URLs, explicit publication workflow |
| Inappropriate adult-minor contact | Guardian controls, supervised channels, reporting and escalation |
| Insider misuse | Least privilege, separation of duties, access logging and review |
| Stale authorization | Re-check on every sensitive operation and background job; prompt revocation |
| Data export leakage | Export permission, scope checks, minimized output, audit and rate limits |
| Compromised service credential | Server-only secrets, rotation, least privilege, secret scanning and incident plan |

## 12. Minimum authorization test matrix

Before a feature is considered ready, automate tests with at least two independent workspaces and multiple roles.

- User A cannot read, update, delete or export User B's personal record.
- A member of School A cannot read or mutate School B records, even with a known record ID.
- A teacher can access only the classes and learners assigned by an authorized school relationship.
- A guardian can access only the learner(s) for whom a valid guardian relationship and consent permit access.
- A tutor cannot enumerate learners or read family details before an authorized booking/relationship exists.
- A tutor cannot access another tutor's private documents, bookings or finance records.
- A finance reviewer cannot approve their own payout or alter tutor verification.
- A judge cannot access entries outside their assigned competition and permitted judging scope.
- A revoked member loses access to direct API calls, exports, signed links and queued jobs within the defined revocation target.
- A user cannot assign a role equal to or higher than their own authority.
- Anonymous users can see only explicitly published allowlisted data.
- Malformed or missing workspace context is denied rather than defaulting to a broad/global workspace.
- Local browser storage does not leak data when accounts are switched on a shared device.
- Audit events are generated for all required privileged actions without storing secrets or full sensitive payloads.

Tests must include both positive cases (authorized access works) and negative cases (unauthorized access is denied). A green UI test alone is insufficient.

## 13. Delivery sequence

1. **Inventory:** map every existing table, file, API, browser storage key and background job to an owner and data classification.
2. **Policy design:** finalize workspace types, role matrix, guardian relationships, permission vocabulary and jurisdiction assumptions.
3. **Prototype validation:** test current per-user RLS, account switching, backup/import, sign-out and recovery using disposable test accounts.
4. **Foundation pilot:** add one organization membership use case in a non-production environment, with additive migrations and two-tenant RLS tests.
5. **Sensitive workflows:** implement guardian consent, tutor review, finance separation and audit before exposing those product features.
6. **Independent review:** conduct security, privacy, accessibility and safeguarding review before a controlled pilot.
7. **Expansion:** reuse the authorization service and policy tests across SEM divisions; do not invent separate ad-hoc access rules for each module.

## 14. Decisions required before implementation

- Initial pilot country and applicable privacy, education, employment and child-protection rules.
- Whether school workspaces are owned by a school legal entity, school branch or network organization.
- Age thresholds, guardian verification and consent rules for each pilot jurisdiction.
- Which data categories are permitted in the first release and their retention periods.
- Whether platform support staff can use audited, time-limited delegated access, and who approves it.
- Required re-authentication and second-approver actions.
- Session revocation target and signed-link lifetime.
- Data export, correction, deletion and account-closure process.
- Whether a user can hold multiple simultaneous roles in the same workspace and how conflicts are resolved.

## 15. Current implementation status

- The SEM master architecture already proposes one person identity with multiple scoped workspace memberships and least-privilege access.
- The SEM Studio prototype review observed Supabase email/password authentication and owner-scoped RLS on four inspected tables.
- That review explicitly was not a full security audit.
- This document is a proposal only. No multi-tenant membership schema, role system, permission service, guardian consent workflow, audit pipeline or production policy is implemented by adding this document.
- The existing per-user prototype must be preserved until a tested migration is explicitly approved.
