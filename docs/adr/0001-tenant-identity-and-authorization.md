# ADR 0001: Tenant identity and authorization

- **Status:** Proposed
- **Date:** 2026-12-06
- **Decision owners:** SEM product owner and security reviewer
- **Scope:** future multi-user and multi-school SEM services

## Context

SEM is expected to support platform administrators, schools, teachers, learners, parents/guardians and reviewers. A browser workspace may contain a local account or school identifier, but a client-controlled identifier can be modified. Local storage, IndexedDB partitions, UI visibility and client-side role checks are not authorization boundaries.

## Proposed decision

1. The server derives the authenticated user identity from a verified session/token. It never trusts a caller-supplied `user_id`, `school_id`, role or owner field as proof of access.
2. School membership and role assignments are stored and checked server-side. Every read, insert, update, delete, export and administrative action is checked against the authenticated user's current membership and permitted scope.
3. Tenant isolation is enforced at the database/API layer with reviewed row-level policies and least-privilege grants. RLS is defense-in-depth; it does not replace table privileges, function privileges or explicit checks in privileged functions.
4. Platform-wide roles are separate from school roles. A school administrator cannot gain platform-wide access by changing client state.
5. Parent/guardian access is limited to explicitly linked children. Learner access is limited to the learner's own profile and authorized class resources.
6. Background jobs and media providers receive narrowly scoped service permissions; they do not inherit broad user access.
7. Account switching and sign-out fence stale client requests. A stale response cannot update the newly active user's workspace or UI state.
8. Local account IDs are partition keys only. They do not authenticate a user, authorize remote actions or prove school ownership.

## Required verification before production

- Anonymous requests cannot read or mutate protected school data.
- User A cannot read, export, update or delete User B's records.
- School A cannot access School B's records, including through nested relationships, search, exports, reports and background jobs.
- A parent cannot access an unlinked learner; a learner cannot access another learner's record.
- Forged owner, school, role and membership fields are ignored or rejected.
- Privileged functions have pinned search paths, narrowly scoped execute grants and explicit authorization.
- Tests run through the real API/authentication layer in a disposable environment, not only mocked browser clients.
- Effective grants, RLS policies, default privileges and service-role boundaries receive independent review.

## Consequences

- Tenant membership and authorization become explicit domain concepts and require reliable lifecycle management.
- Some operations need server-side joins/checks and may cost more than trusting client fields; that is an intentional security trade-off.
- Existing production Supabase grants and policies must be reviewed separately. This ADR authorizes no production change.

## Alternatives rejected

- **Client-supplied tenant ID as authorization:** rejected because callers can alter it.
- **UI-only role restrictions:** rejected because hidden controls do not protect APIs.
- **RLS-only assurance:** rejected because grants, privileged functions, storage and background jobs also require review.
- **Shared school admin account:** rejected because it prevents accountable per-person audit and safe revocation.
