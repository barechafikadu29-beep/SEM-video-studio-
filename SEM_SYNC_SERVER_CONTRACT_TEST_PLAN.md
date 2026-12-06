# SEM Sync Server Contract — Test Plan

**Status:** proposed contract and test plan only — NOT IMPLEMENTED and NOT APPLIED.
**Scope:** future server-side sync RPC and disposable-database tests for the four SEM content tables.
**Safety:** no live schema, grants, policies, functions, data, or production application code may be changed as part of this plan.

## 1. Purpose and non-negotiable boundary

The browser IndexedDB outbox is a durable delivery queue, not an authorization system. Its `accountId`, lease token, local timestamps, and claimed record scope are all untrusted client input. The server must derive the acting user from the verified Supabase session (`auth.uid()`) on every call.

Initial supported record types are strictly limited to:

- `sem_scripts`
- `sem_content_plans`
- `sem_media_assets`
- `sem_approval_items`

No client-provided table name, SQL fragment, owner ID, role, or arbitrary column list may be used to construct dynamic SQL. The server implementation must map each allowlisted record type to a reviewed, fixed table/column operation.

## 2. Proposed RPC contract (design target, not an existing API)

A future authenticated RPC may accept one operation envelope:

- `operation_id`: stable client-generated idempotency key.
- `record_type`: one of the four allowlisted types.
- `record_id`: target record identifier.
- `operation_type`: `upsert` or `delete`.
- `expected_revision`: last server revision observed by the client.
- `payload`: JSON object for an upsert; absent/null for delete.
- Optional schema-version field if a reviewed migration introduces explicit payload versioning.

The server must **not** accept `account_id` or `user_id` as authority. If the envelope includes one for diagnostics or compatibility, it must be ignored for authorization and checked against the authenticated owner only as a consistency assertion.

The server response should be a small, validated receipt containing:

- `operation_id`, authenticated `account_id`, `record_id`, and `record_type`.
- `outcome`: `applied` or `replayed`.
- strictly advanced `revision`.
- `deleted` boolean matching the operation type.
- optionally a server timestamp and receipt identifier.

The client removes an outbox row only after validating the complete response scope, outcome, and advancing revision. A conflict, permission error, malformed response, or unknown outcome must leave the local operation available for retry or human resolution.

## 3. Transactional server invariants

1. **Authenticated owner:** derive owner from `auth.uid()`; reject null/anonymous identity.
2. **Allowlist:** reject unknown record types and operation types before table mutation.
3. **Owner isolation:** every read, lock, update, delete, and receipt lookup is constrained by the derived owner.
4. **Atomic receipt + mutation:** insert the idempotency receipt and apply the record mutation in the same database transaction. A failed mutation must not leave a success receipt.
5. **Unique idempotency:** enforce a database uniqueness constraint for owner + operation ID (and bind the key to an immutable request fingerprint). Concurrent duplicate requests must result in one applied mutation and one replay response, not two mutations.
6. **Key reuse detection:** if the same owner reuses an operation ID with a different fingerprint, reject it; never return the prior receipt as if the changed request had succeeded.
7. **Compare-and-swap:** for an existing record, apply only when its current revision equals `expected_revision`; advance revision atomically. A stale revision returns a conflict without mutation or success receipt.
8. **Create semantics:** define and test the expected revision for a not-yet-existing record (for example, a documented zero/initial revision) before implementation; do not guess it in client code.
9. **Delete semantics:** use a revisioned tombstone or another explicitly reviewed deletion receipt so retries and offline clients cannot resurrect deleted content. Physical deletion is not assumed safe.
10. **No privilege escalation:** no SECURITY DEFINER function unless required and separately reviewed; if used, pin `search_path`, schema-qualify all objects, validate inputs, derive owner from `auth.uid()`, and revoke unintended `EXECUTE` grants in the same migration transaction.
11. **Independent authorization:** RLS and minimum SQL grants remain defense in depth. Do not assume RLS protects `TRUNCATE` or other table-level privileges.

Before coding, inspect the actual four table schemas and confirm whether revision, deletion/tombstone, and receipt fields/tables already exist. This plan does not assert that they currently exist.

## 3A. Verified current schema baseline (read-only inspection, 2026-12-04)

A read-only schema inspection of the linked `sem-studio` project confirmed the following current state:

| Table | Current key/data shape | Revision / tombstone support |
|---|---|---|
| `sem_scripts` | UUID primary key; `user_id`; title/category/language/format/script_text/status; created_at/updated_at | No revision or deletion marker |
| `sem_content_plans` | UUID primary key; `user_id`; title/platform/language/planned_date/status/notes; created_at | No revision or deletion marker |
| `sem_media_assets` | UUID primary key; `user_id`; title/media_type/language/file_url/notes; created_at | No revision or deletion marker |
| `sem_approval_items` | UUID primary key; `user_id`; title/content_type/language/status/scheduled_for/notes; created_at | No revision or deletion marker |

All four tables have RLS enabled and a foreign key from `user_id` to `auth.users(id)`. This inspection was read-only. It did not alter schema, grants, policies, rows, or functions.

**Design consequence:** the proposed CAS/replay/tombstone contract cannot be implemented safely by assuming the existing tables already carry a revision. A reviewed design must add durable revision state and tombstone semantics (either explicit per-row columns plus a deletion ledger, or a separate owner-scoped record-state table), as well as an idempotency receipt table. The choice must be tested for concurrency, retention, restore semantics, and foreign-key behavior before any migration is drafted.

The current SEM Studio browser code still uses direct Supabase upserts for `sem_scripts`, `sem_content_plans`, and `sem_media_assets`; this proposed RPC is not present and `sem_approval_items` is not part of that current direct-sync batch. Do not infer that the outbox or RPC is integrated.

## 3A.1 Exact column metadata and field constraints (read-only inspection, 2026-12-04)

A second verbose metadata inspection confirmed the following column types, nullability, defaults and check constraints without changing the project:

| Table | Client payload columns and constraints |
|---|---|
| `sem_scripts` | `title` text NOT NULL; `category` text NULL; `language` text NOT NULL DEFAULT 'English'; `format` text NOT NULL DEFAULT '9:16'; `script_text` text NOT NULL DEFAULT ''; `status` text NOT NULL DEFAULT 'Draft', constrained to Draft / Needs review / Approved |
| `sem_content_plans` | `title` text NOT NULL; `platform` text NULL; `language` text NULL; `planned_date` date NULL; `status` text NOT NULL DEFAULT 'Idea'; `notes` text NOT NULL DEFAULT '' |
| `sem_media_assets` | `title` text NOT NULL; `media_type` text NULL; `language` text NULL; `file_url` text NULL; `notes` text NOT NULL DEFAULT '' |
| `sem_approval_items` | `title` text NOT NULL; `content_type` text NULL; `language` text NULL; `status` text NOT NULL DEFAULT 'Needs review', constrained to Needs review / Approved / Changes requested; `scheduled_for` timestamptz NULL; `notes` text NOT NULL DEFAULT '' |

All four tables use UUID `id` primary keys and `user_id` foreign keys to `auth.users(id)`. The tables have server defaults for `id`, `user_id`, and creation timestamps; `sem_scripts` also has `updated_at`. Those server-managed columns are intentionally excluded from client payload allowlists. The generic PostgreSQL prototype validates payload field names, types, nullable fields, the two known status checks, and date/time parsing, but it does not yet reproduce table defaults, triggers, actual row storage or all production constraints.

**Payload semantic decision required before integration:** the disposable prototype's upsert branch is a full-record replacement, not a JSON patch. For an update, omitted nullable columns are written as `NULL`, and omitted non-null columns receive the table/default fallback values. Therefore the future client adapter must construct a complete, normalized snapshot for every upsert (including explicit nulls and all defaulted fields), or the server contract must be redesigned and tested as a field-level patch with explicit presence tracking. Never pass a partial object and assume omitted fields are preserved. Before selecting either behavior, capture representative create/edit/status-change payloads from the actual app, define per-table normalization for legacy localStorage rows, and add regression tests proving that an edit to one field cannot erase unrelated fields. This is an unresolved integration gate, not an approved behavior for production.

## 3A.2 Cryptographic helper location (read-only inspection, 2026-12-04)

The connected Supabase project already has `pgcrypto` installed in the `extensions` schema. The disposable prototype now calls the schema-qualified `extensions.digest(bytea,text)` helper, grants the non-login function owner only the required `USAGE` and `EXECUTE`, and verifies that client roles cannot access the extension schema or helper in the test environment. No extension was installed, moved, or modified in the live project.

## 3B. Required write-path cutover before enabling the contract

The current browser app still performs direct PostgREST writes: upserts to `sem_scripts`, `sem_content_plans`, and `sem_media_assets`, plus a direct delete path for content plans. Those writes do not carry an operation ID, expected revision, or idempotency fingerprint. They therefore bypass any separate revision/receipt state and would make server-side CAS guarantees unreliable if allowed to continue alongside the proposed RPC.

Before enabling the new contract, the disposable-environment design must prove a single authoritative write path:

1. Inventory every browser, edge-function, admin, and automation writer for the four tables.
2. Move every mutation (create, update, delete, approval transition) to the reviewed operation endpoint; no client may mutate a record directly around the receipt/revision protocol.
3. Preserve read access only where needed and keep existing owner-scoped RLS on reads.
4. Remove direct client write privileges only after the replacement RPC is tested end-to-end, including sign-in, normal editing, delete, approval, offline replay, and rollback.
5. Confirm service/admin workflows either use the same operation contract or have an explicitly separate, audited server-only path that also advances revision/tombstone state.
6. Seed revision state for existing records before enabling CAS. Define a migration baseline for existing rows and verify every current record receives exactly one initial revision; a missing state row must not silently make a legacy record appear newly created.
7. Prevent direct writes from creating or changing records without updating the revision ledger. Database triggers are not a substitute for operation receipts and expected-revision validation unless a separately tested design proves the complete invariant.

A likely least-privilege implementation is a narrow exposed RPC entry point backed by a private, carefully constrained database routine, with explicit function EXECUTE grants and no direct authenticated table-write grants. This is only an architecture candidate, not a selected implementation. Prefer `SECURITY INVOKER` where feasible; if a privileged routine is genuinely required, use a minimal owner role, empty/pinned `search_path`, schema-qualified objects, explicit `auth.uid()` ownership checks, fixed table/column branches, and explicit revocation from `PUBLIC` and `anon`. Review effective privileges and test the exact PostgREST call path. Do not create a `SECURITY DEFINER` routine merely to bypass a permission error.

The cutover must be atomic from the application's perspective: do not revoke the old writer before the new endpoint and client are deployed and verified; do not enable the outbox against a mixed writer model. The rollback plan must state how writes are paused, how revisions and receipts remain consistent, and how to return to the previous app without allowing stale direct writes to overwrite newer state.

## 3C. Candidate metadata model for disposable proof-of-concept (not selected or implemented)

The simplest candidate to test is a pair of owner-scoped tables in a non-exposed `private` schema:

- `private.sem_sync_record_state`: `user_id`, `record_type`, `record_id`, `revision`, `deleted`, `updated_at`; composite primary key `(user_id, record_type, record_id)`.
- `private.sem_sync_operation_receipts`: `user_id`, `operation_id`, `request_hash`, `record_type`, `record_id`, `operation_type`, `outcome`, `revision`, `deleted`, `created_at`; unique key `(user_id, operation_id)`.

This candidate keeps payload content out of the receipt ledger and retains a compact tombstone after a content row is deleted. The exact schema, indexes, RLS policies, grants, receipt retention and function ownership must be reviewed in the disposable environment before selection.

Proposed initial revision rules to test:

- A never-seen record has logical revision `0`; a successful first upsert returns revision `1`.
- Existing rows are backfilled to an explicitly documented starting revision before CAS is enabled; do not treat existing rows as revision zero.
- An update/delete requires exact equality with the current state revision and advances it by exactly one.
- Delete advances the state revision and marks the state row deleted in the same transaction as the content-row deletion.
- A stale upsert cannot recreate a tombstoned record. Restore/recreate semantics are out of scope until a separate operation and authorization policy are defined.
- A replay returns the original committed receipt, even if the record has since advanced further; the receipt must still be bound to the original immutable request hash.
- Receipt retention must exceed the maximum supported offline retry horizon. Tombstone retention must prevent stale clients from resurrecting deleted IDs.

The transaction proof must cover two separate concurrency dimensions: duplicate requests racing on the same `(user_id, operation_id)`, and distinct operations racing on the same `(user_id, record_type, record_id)`. Use database uniqueness and row locks/CAS, not client leases or browser timestamps. Any placeholder state-row insertion for a new record must be protected by the composite unique key and followed by a row lock before comparing/updating its revision.

This is a testable proposal only. It is not a migration, schema commitment, or permission to create these tables in the linked live project.

## 3D. Disposable PostgreSQL prototype — initial passing evidence

A test-only PostgreSQL 17 environment now runs in GitHub Actions using a temporary service container. The prototype SQL is in `test-online/SEM-Studio-Online/server-contract/disposable-contract.sql`; sequential assertions are in `run-contract-tests.sql`; concurrent race checks are in `run-concurrency-tests.sh`; workflow: [SEM disposable PostgreSQL sync contract](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47325830990).

Run [47331659529](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47331659529) passed both stages on the current prototype:
- Sequential checks: owner derived from simulated `auth.uid()`, forged `account_id`/`user_id` ignored for ownership, applied/replayed idempotency, same-key/different-payload rejection, stale-revision conflict, revision advance, tombstone creation, anti-resurrection, owner partition isolation, anonymous EXECUTE denial, private-schema and direct-table privilege isolation, owner-scoped RLS on all four disposable SEM table copies, forced owner-scoped RLS on private revision and receipt tables (including table-owner enforcement), legacy-row rejection until revision backfill and successful post-backfill update, non-login/non-superuser function owner verified not to bypass RLS, no direct client access to private receipts/revision metadata, no public-schema CREATE for the function owner, public wrapper verified as `SECURITY INVOKER`, private core verified as `SECURITY DEFINER` with empty `search_path`, strict non-negative integer revision validation, server-side 2 MiB payload ceiling, strict operation-envelope allowlist, and record-specific payload allowlists for all four SEM types with invalid field/type/date rejection.
- Concurrent checks: duplicate requests for the same operation serialize to one `applied` and one `replayed` receipt; distinct operations racing with the same expected revision produce exactly one winner and one revision conflict.
- The workflow is repeatable in an ephemeral PostgreSQL 17 service container, matching the connected project's PostgreSQL 17 major version, and does not connect to Supabase.

**Limits of this evidence:** the service is a clean PostgreSQL 17 container, not a Supabase branch. The prototype uses a simulated `auth.uid()` backed by a session setting and disposable copies of the four currently audited SEM table schemas, with fixed table-specific mutation branches and owner-scoped RLS policies. The public wrapper/private implementation split is a safer candidate boundary, but it does not exercise actual Supabase JWT verification, PostgREST schema exposure and RPC dispatch, production RLS/grants/default privileges, migration/backfill against existing production rows, or the application client. The disposable table copies and field allowlists mirror the current read-only metadata but still require reconciliation against future schema changes and full application behavior. The prototype function is an architecture experiment only; do not deploy it or connect it to production. These remaining checks are required before selecting an RPC implementation.

## 4. Disposable-database test matrix

| Area | Test | Expected result |
|---|---|---|
| Authentication | Anonymous caller invokes sync RPC | Denied; no row or receipt created |
| Ownership | User A writes a record owned by user B | Denied; no mutation |
| Ownership | User A submits a forged `account_id` for B | Server still derives A; no access to B |
| Ownership | User A attempts to read/replay B's receipt | No receipt or record disclosure |
| Allowlist | Unknown record type/table name | Rejected before dynamic table access |
| Validation | Unknown operation type, invalid ID, wrong payload type, oversized payload | Rejected with no mutation |
| Revision | Correct expected revision | One atomic update and revision increment |
| Revision | Stale expected revision | Conflict; original row unchanged |
| Concurrency | Two different operations use the same expected revision concurrently | At most one wins; other receives conflict |
| Idempotency | Same owner/key/fingerprint sent twice sequentially | One mutation; second returns same logical receipt as replay |
| Idempotency | Same owner/key/fingerprint sent concurrently | One mutation; one applied result and one replay result |
| Idempotency | Same owner/key but changed payload/type/record ID | Rejected as key reuse; no second mutation |
| Lost response | Server commits, client simulates lost response, then retries | Retry returns replay receipt; no duplicate mutation |
| Delete | Delete operation commits and is retried | Stable tombstone/receipt; no resurrection |
| Delete | Stale upsert follows a newer tombstone | Conflict or explicit rejection; deleted record is not resurrected |
| Response | Missing/mismatched scope, unknown outcome, non-advancing revision, wrong deleted flag | Client rejects acknowledgement and retains queue item |
| Grants | `anon` attempts table/RPC access | Denied |
| Grants | `authenticated` has only intended CRUD/RPC privileges | Allowed only within RLS owner policy |
| Grants | `authenticated` attempts TRUNCATE/TRIGGER/REFERENCES/MAINTAIN | Denied |
| RPC privileges | Unintended role invokes function | Denied |
| Rollback | Migration is rolled back in disposable project | Prior grants/schema behavior restored |

## 5. Test execution rules

- Use a disposable Supabase project or isolated PostgreSQL instance with representative roles and RLS. Never use production for destructive or concurrency tests.
- Seed two synthetic users (A and B), records, and receipts. Do not use real teacher/student content.
- Run concurrency tests with independent database sessions, not sequential mocked calls.
- Assert both response bodies and persisted database state after every negative test.
- Include a test proving a transaction rollback leaves neither a content mutation nor an idempotency receipt.
- Capture migration version, database version, role grants, RLS policies, test output, and rollback evidence.
- Keep service-role credentials out of browser code, logs, and test artifacts.
- Treat test success as necessary but not sufficient: require code review of SQL, grants, RLS, search_path, locking strategy, and rollback plan.

## 6. Known project-specific prerequisites

The read-only SEM audit dated 2026-12-04 found RLS owner policies on all four tables, but also broader-than-needed direct grants to `anon` and `authenticated`, including `TRUNCATE`, `TRIGGER`, `REFERENCES`, and `MAINTAIN`. It also found public-schema default function EXECUTE grants to client roles while no public functions currently exist. These are least-privilege remediation gates, not proof of a currently exploitable endpoint.

Use `SEM_SUPABASE_LEAST_PRIVILEGE_REMEDIATION_PLAN.md` as the separate draft for reviewing those permissions. Do not combine permission cleanup and new sync-RPC creation into one unreviewed production change.

## 7. Exit criteria before integration

- Every test in the matrix passes in the disposable environment.
- The actual record schema and revision/tombstone strategy are documented.
- RLS and direct/default grants are independently reviewed and least-privilege remediation has a tested rollback.
- Cross-account and anonymous denial are demonstrated with real database roles.
- Duplicate, concurrent, replay, lost-response, stale-revision, and tombstone tests prove atomic behavior.
- The browser outbox CI remains green across Chromium, Firefox and WebKit.
- The application-level logout/account-switch integration tests pass.
- Explicit human approval is obtained before any production migration, live RPC enablement, merge, or deployment.

**Current decision: keep the IndexedDB adapter isolated. This document is a specification for future disposable-environment work, not authorization to change the live Supabase project.**


## 3D. PostgreSQL 17 disposable contract verification (2026-12-04)

The updated isolated contract workflow passed on PostgreSQL 17.12 in [run 47332699797](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47332699797). The sequential assertion phase passed, and the independent-session concurrency phase passed. The tested candidate includes all-four-record-type update/delete branches, owner derivation from simulated `auth.uid()`, owner-scoped RLS, forced RLS on private state/receipt tables, private metadata isolation, idempotent replay/key-reuse rejection, CAS conflict/revision advance, tombstone anti-resurrection, anonymous RPC denial, payload validation/size ceiling, and concurrent duplicate plus same-revision race behavior.

This is stronger disposable PostgreSQL evidence, not Supabase integration evidence. It does not prove real JWT verification, PostgREST exposure, production grants/default privileges, application payload completeness, production migration/backfill, or a safe direct-writer cutover. The candidate SQL remains non-deployable until those gaps are separately resolved and reviewed.

## 3E. Latest exact-HEAD CI rerun (2026-12-04)

After the documentation update at commit `e0ce9019eb417291cc6b572f2353ed3cc7597634`, the current-HEAD PostgreSQL 17 disposable contract workflow [47336355794](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355794), outbox-core workflow [47336355829](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355829), session-fence workflow [47336355806](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355806), and IndexedDB unit plus Chromium/Firefox/WebKit browser workflow [47336355857](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355857) all completed successfully. This confirms the latest documentation-only commit did not break these isolated test suites. It does not close the real Supabase integration, migration/backfill, production privilege review, or single-writer cutover gates.
