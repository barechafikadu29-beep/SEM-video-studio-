# SEM Sync Outbox Risk Register

**Scope:** isolated IndexedDB outbox prototype on `sem-indexeddb-outbox-adapter`.
**Status:** engineering review; not production approval.
**Last reviewed:** 2026-12-04.
**Boundary:** no live Supabase changes, app integration, deployment, or public publishing.

## Verification evidence

GitHub Actions run #34 on commit `61cf7b927bb032db81136231e79a95844439e2e7` completed successfully:
- Unit-test workflow step passed.
- Browser-only bundle build passed.
- Chromium installation passed.
- Real-browser IndexedDB workflow step passed.
- Browser coverage in run #34 includes two-tab claim contention, closed-tab lease expiry/reclaim and stale-ack rejection, and page-reload persistence without duplicate enqueue.
- A later hardening commit changes blocked database-upgrade handling so the open request remains pending until the old connection closes. A real-browser blocked-upgrade test has been added; its CI result is pending and must not be treated as passed.
- The payload size guard and a boundary test were added, and the workflow path filters now include the pure core module so core changes trigger CI.

A green run establishes only the behavior exercised by those tests. It does not prove production security, all-browser compatibility, server transaction correctness, or resilience to every storage failure.

## Risks and required controls

| ID | Risk | Severity before mitigation | Required control / acceptance evidence |
|---|---|---|---|
| R1 | Client-supplied `accountId` mistaken for authorization | Critical | Server derives owner from authenticated session (e.g. `auth.uid()`); ignore client owner claims; verify ownership on every mutation; test cross-account attempts in disposable DB. |
| R2 | XSS or local browser-profile access reads/modifies IndexedDB | High | Never store credentials, session tokens, or secrets; treat all queue contents as untrusted; strict schema validation and output encoding; CSP and dependency review; document shared-device exposure. |
| R3 | Duplicate/reordered writes after timeout, retry, or lease expiry | High | Server-side unique idempotency receipt and atomic mutation+receipt transaction; bind operation key to immutable request fingerprint; test concurrent duplicate requests and lost responses. |
| R4 | Local lease clock jumps forward/backward | Medium–High | Treat leases as a local worker coordination hint only; server revision/CAS/idempotency is authoritative; add fake-clock tests for forward/backward jumps and malformed timestamps. |
| R5 | IndexedDB eviction, user clearing data, private mode, quota exhaustion, corruption | High for unsynced work | Surface unsynced status and export/retry guidance; catch quota/abort/open failures; request persistent storage only where justified; never promise offline queue is permanent. |
| R6 | Browser upgrades/versionchange/blocked connections | Medium | Test upgrade with two open tabs, close/reopen lifecycle and blocked-upgrade recovery across Chromium, Firefox and WebKit. |
| R7 | Malformed or stale acknowledgement deletes valid work | High | Keep strict response validation; verify server receipt and revision; add tests for missing/extra/mistyped fields, stale response, replay and delete/upsert mismatches. |
| R8 | Poisoned or oversized payload exhausts storage or attacks server | High | Client core now rejects serialized upsert payloads above 2 MiB and validates JSON-only values/depth; server must independently enforce stricter per-record schema, field and size limits; test boundary sizes and invalid types. |
| R9 | Old client sends operations after logout/account switch | High | Before sending, compare active authenticated user ID with queued account scope; pause mismatched queue; server always authorizes from session; define logout retention/purge UX. |
| R10 | CI gives false confidence from one browser and small test set | Medium | Add Firefox/WebKit, failure-injection, upgrade, quota and reload/close scenarios; pin dependencies and review dependency changes. |
| R11 | Existing SEM Supabase tables have broader SQL grants than their RLS policies require | High | Read-only catalog check on 2026-12-04 found `anon` and `authenticated` grants including CRUD plus `TRUNCATE`, `TRIGGER`, `REFERENCES` and `MAINTAIN` on all four SEM tables. All four RLS policies currently target `authenticated` and constrain rows with `auth.uid() = user_id`; that does not make broad grants least-privilege, and RLS does not protect `TRUNCATE`. Review and stage explicit least-privilege grants/revokes with rollback and re-test anon/authenticated paths before enabling new sync RPCs. No grant changes have been applied. |
| R12 | Default privileges may expose newly created public RPC functions to anon/authenticated | High | Read-only catalog check on 2026-12-04 found default EXECUTE grants for `anon` and `authenticated` on new public functions (for both `postgres` and `supabase_admin` grantors). The public schema currently has no functions, so this is a future-exposure risk rather than an existing callable public RPC. Any future sync RPC must explicitly revoke unintended EXECUTE from `PUBLIC`/`anon`, grant only intended roles, pin `search_path` for any SECURITY DEFINER function, derive owner from `auth.uid()`, and pass anon/authenticated authorization tests. No functions or default privileges were changed. |

## Code-level observations

- Cryptographically secure lease token generation is preferable to `Math.random()`; it is not authentication and does not make local data confidential.
- The adapter's `accountId` is a local partition key only.
- IndexedDB transaction completion is the persistence boundary exposed by the browser; default durability and device storage policy still vary.
- Browser wall-clock timestamps are not a trusted distributed clock. Server compare-and-swap and idempotency must decide correctness.
- The allowlist of record types is useful defense-in-depth, but server-side table/field allowlists remain mandatory.
- The current Playwright workflow runs Chromium only. Cross-browser and quota/eviction behavior remain unverified.
- A 2 MiB serialized upsert payload ceiling is enforced in the pure core. Server-side limits are still required; this ceiling is not a substitute for schema validation.
- IndexedDB `blocked` is a non-terminal upgrade notification. The adapter now waits for the request to complete and exposes an optional notification callback; the new blocked-upgrade regression test is awaiting CI.

## Release gates (must all pass before live integration)

1. Disposable PostgreSQL/Supabase integration tests prove atomic compare-and-swap, unique idempotency receipts, replay behavior, tombstones, ownership enforcement and concurrent duplicate handling.
2. RLS, table grants and default function privileges are independently reviewed; test authenticated cross-account and anonymous access. Explicitly revoke unnecessary table privileges and unintended function EXECUTE grants. Never rely on RLS alone to protect TRUNCATE or privileged paths.
3. Browser suite passes on Chromium, Firefox and WebKit, including upgrade/blocked DB, reload, close/reopen, clock changes, stale worker, malformed data and storage failure.
4. Logout/account-switch behavior and unsynced-data recovery are specified and tested.
5. A documented rollback plan and observability for stuck, retried, blocked and permanently rejected operations exist.
6. Human review explicitly approves the integration plan. No automatic merge or deployment.

## Current decision

**Keep isolated. Do not merge or connect this prototype to the live sync loop yet.** Continue with failure-injection and cross-browser tests, then server contract tests in a disposable environment. The existing live project's table-grant review is also a release gate; do not apply permission changes without a separately reviewed migration and rollback.