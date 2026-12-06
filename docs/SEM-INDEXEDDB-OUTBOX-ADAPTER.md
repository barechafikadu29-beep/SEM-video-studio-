# SEM Durable IndexedDB Outbox Adapter — Prototype

**Status:** isolated browser-storage adapter and synthetic tests. Not integrated into the SEM Studio UI and does not send network requests.

## What this adds

- Stores queued operations in IndexedDB using a compound `(accountId, operationId)` key.
- Persists payload snapshots and lifecycle state across page reloads and browser restarts.
- Makes enqueue idempotent within an account; reusing a key with different operation content is rejected.
- Claims work in a read/write transaction so two tabs cannot both claim the same pending operation at once.
- Uses expiring leases. If a tab/browser closes while an operation is in-flight, another worker can reclaim it after the lease expires.
- Rejects acknowledgements from stale leases and verifies account, record and advancing server revision before removing an operation.
- Preserves retry and blocked states; listing and claiming operate only on the account partition supplied by the caller. This is a storage partition, not an authorization boundary.

## API

The CommonJS module exports `createIndexedDbOutbox({ indexedDB?, dbName?, now?, leaseMs?, createLeaseToken? })`.

The returned adapter provides:
- `enqueue(operation)` — requires an allowlisted `recordType` so the future server RPC can route to the correct table safely.
- `list(accountId)`
- `claimNext(accountId)`
- `acknowledge(accountId, operationId, leaseToken, result)`
- `fail(accountId, operationId, leaseToken, error, { blocked? })`
- `close()`

The injected clock and lease-token factory exist for deterministic tests. Production callers must provide the authenticated account ID from the active session, not from an untrusted form field. Account scoping is a local isolation boundary, not authorization; the server must still derive ownership from the authenticated session.

## Crash and concurrency behavior

A claim is recorded as `in-flight` with a fresh, non-empty lease token and expiry in the same IndexedDB transaction. The adapter prefers `crypto.randomUUID()` and rejects reuse of the previous token when reclaiming an expired lease. A later claimant may reclaim only an expired lease. The previous lease token can no longer acknowledge or fail that operation. An expired lease is rejected even before another worker reclaims it. Claim attempts are counted, and the original expected server revision and immutable payload are retained across retries.

A lease is not a substitute for server idempotency. A request may reach the server and the browser may crash before receiving its response. The server-side operation receipt and compare-and-swap RPC described in the separate sync contract are still mandatory before network integration.

## Logout and account-switch policy (required before app integration)

The adapter is deliberately not a session manager. The integrating application must enforce these rules:

1. **Pause first:** on logout, token/session expiry, or account change, stop scheduling new claims immediately and cancel timers/listeners owned by the previous session. Do not start a new claim until the authenticated session has been re-read.
2. **Bind every send to the live session:** immediately before dispatch, compare the operation's local `accountId` with the account ID obtained from the current authenticated session. If they differ, leave the operation untouched and do not send it. Never trust a form value, cached UI selection, or queue row as proof of identity.
3. **Never transfer queues:** an operation belonging to account A must never be relabelled, copied into, or sent using account B's session. The server must derive ownership from the verified session and reject cross-account attempts regardless of client checks.
4. **Handle in-flight requests carefully:** logout cannot retract a request already accepted by the network. Do not dispatch additional work after the boundary. If the old request returns, process its acknowledgement only against the original account/operation/lease tuple; never apply its response to the newly active account. Server idempotency must make retry/replay safe.
5. **Preserve unsynced work by default:** do not silently delete pending, retry, in-flight, or blocked operations at logout. Keep them partitioned under their original account and show a clear unsynced-work indicator when that account next signs in. Any explicit discard/export action needs clear per-account confirmation and must not run automatically.
6. **Shared-device privacy:** explain that browser storage is not encrypted and other users of the same browser profile may access local data. Provide a deliberate sign-out-and-clear option only after warning that unsynced drafts may be permanently lost; clearing one account must never clear another account's queue.

Acceptance tests before integration: account A queues an operation, logs out, account B signs in, and no A operation is dispatched; an already in-flight A response cannot mutate B's workspace; returning as A resumes only A's queue; clearing A leaves B's queue intact; server-side cross-account replay is denied. These are integration requirements, not behavior currently implemented by this adapter.

## Deliberate safety boundaries

- No SEM app integration, automatic sync loop, Supabase calls, SQL, migrations, RLS or live data changes.
- No encryption. IndexedDB is origin-scoped browser storage, not a secure vault on shared devices.
- No queue deletion/clear API is exposed.
- The adapter validates persisted rows before listing or claiming. Malformed rows cause a fail-closed error and remain stored for explicit diagnosis/recovery; they are not silently deleted.
- The adapter is a prototype; schema upgrade, actual quota exhaustion, browser eviction, multi-device conflict UI, retention, and backup/restore still need explicit design and tests.
- The outbox component by itself does not solve deletion tombstones or the existing remote-wins merge behavior. A separate isolated workspace adapter now provides local tombstones and a read-only snapshot API, but neither component is integrated with the active application merge/sync path.
- Do not connect it to the live app until the server-authoritative RPC, idempotency receipt, tombstone strategy, and disposable-database security tests pass.

## Verification

The focused Node suite uses `fake-indexeddb` only as a test implementation. It exercises persistence across close/reopen, account isolation, idempotent enqueue, concurrent claims, expired-lease recovery, stale-lease rejection, revision-checked acknowledgement, retry and blocked outcomes. No real user records or Supabase session are used.


## Cross-browser workspace snapshot verification (2026-12-06)

The companion isolated workspace adapter now supports atomic local delete/tombstone/pending-operation persistence and a read-only recovery snapshot. The browser workflow includes a two-tab race test that passed in Chromium, Firefox, and WebKit. The complete Playwright suite reported **81 passed (28.2s)** on commit `847f356e9c1c4f36bc49a4856c7581508f5df8bc`.

This result covers the current automated scenarios only. It does not establish quota/crash recovery, localStorage migration, production account authorization, live Supabase delivery, conflict UI, or application integration. Keep the workspace and outbox prototypes isolated until the migration and server contract gates are satisfied.
