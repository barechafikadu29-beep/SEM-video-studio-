# SEM Durable IndexedDB Outbox Adapter — Prototype

**Status:** isolated browser-storage adapter and synthetic tests. Not integrated into the SEM Studio UI and does not send network requests.

## What this adds

- Stores queued operations in IndexedDB using a compound `(accountId, operationId)` key.
- Persists payload snapshots and lifecycle state across page reloads and browser restarts.
- Makes enqueue idempotent within an account; reusing a key with different operation content is rejected.
- Claims work in a read/write transaction so two tabs cannot both claim the same pending operation at once.
- Uses expiring leases. If a tab/browser closes while an operation is in-flight, another worker can reclaim it after the lease expires.
- Rejects acknowledgements from stale leases and verifies account, record and advancing server revision before removing an operation.
- Preserves retry and blocked states; account-scoped listing never exposes another account's queued records.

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

## Deliberate safety boundaries

- No SEM app integration, automatic sync loop, Supabase calls, SQL, migrations, RLS or live data changes.
- No encryption. IndexedDB is origin-scoped browser storage, not a secure vault on shared devices.
- No queue deletion/clear API is exposed.
- The adapter is a prototype; schema upgrade, quota exhaustion, browser eviction, multi-device conflict UI, retention, and backup/restore still need explicit design and tests.
- The adapter does not solve deletion tombstones or the existing remote-wins merge behavior.
- Do not connect it to the live app until the server-authoritative RPC, idempotency receipt, tombstone strategy, and disposable-database security tests pass.

## Verification

The focused Node suite uses `fake-indexeddb` only as a test implementation. It exercises persistence across close/reopen, account isolation, idempotent enqueue, concurrent claims, expired-lease recovery, stale-lease rejection, revision-checked acknowledgement, retry and blocked outcomes. No real user records or Supabase session are used.
