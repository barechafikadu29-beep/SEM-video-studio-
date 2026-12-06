# SEM Isolated IndexedDB Migration Lease Adapter

## Status

Prototype only. This adapter is deliberately separate from the SEM app database, workspace, outbox, sign-in flow, migration runner, Supabase and production sync. It does not provide authentication or authorization and is not approved for integration.

## Database isolation

- Default database: `sem-migration-lease-prototype-default`.
- Every configured database name must begin with `sem-migration-lease-prototype-`; the adapter refuses other names.
- Database version: 2 (upgrades the isolated prototype database from version 1 when present).
- Stores: `migrationLeases` (key path `accountId`) and `protectedStages` (compound key path `accountId,migrationId,stageId`).
- `protectedStages` has a non-unique compound index `byAccountMigration` on `accountId,migrationId`; reads query this index and do not scan other accounts' stage rows.
- No production database name, workspace store, outbox store, or user data is read.

## Transaction contract

Acquisition, renewal and release each perform the lease read, pure decision, and conditional write inside one IndexedDB `readwrite` transaction on `migrationLeases`. IndexedDB serializes conflicting readwrite transactions for the same database/store. The adapter resolves only from `transaction.oncomplete`; request success is not reported as a committed operation. Request errors and aborts reject the promise.

A protected stage write reads the current account lease and validates account, migration, holder, fence and expiry inside the same `readwrite` transaction that writes the stage to `protectedStages`. A stale proof returns `stale_lease` without writing. Structured-clone/write failures abort the transaction and reject; no success result is returned.

A transaction is the atomic boundary. Do not split its read and write into separate transactions or write directly to `protectedStages` outside this adapter.

## Clock and expiry limitations

The adapter accepts an injected clock and defaults to the browser's `Date.now()`. This makes tests deterministic but does not make wall-clock time trustworthy. Device clock rollback/forward, clock skew between tabs/devices, suspension and a clock change near transaction completion remain limitations. The IndexedDB transaction serializes competing mutations, but expiry is still evaluated using caller-provided local time. This lease is a local coordination mechanism, not a security boundary or server authorization proof.

A future production design needs a documented expiry/clock policy, conservative skew bounds, recovery behavior, and server-side authorization/fencing for any remote side effect. Do not use a browser lease as proof of user identity.

## Connection lifecycle and failure behavior

- `versionchange` closes the adapter connection so a later upgrade can proceed.
- An upgrade blocked by another connection is reported as an error; callers must not assume the operation succeeded.
- Missing IndexedDB, malformed records, invalid clocks, invalid database names, request errors, transaction setup exceptions and transaction aborts fail closed. A synchronous setup exception explicitly aborts the opened transaction before rejecting.
- A tab that closes without releasing leaves the last lease record; a later tab may reclaim it only after its supplied clock considers it expired, and receives a higher fence. This is distinct from proving recovery after an operating-system process kill.
- Browser eviction, private-browsing persistence, OS shutdown durability and quota exhaustion have not been exhaustively verified.

## Verification added

- Node tests use `fake-indexeddb` for competing transactions, account isolation, takeover/fencing, stale protected writes, account-and-migration-indexed stage reads, transaction abort, synchronous transaction-setup failure/abort, and a simulated synchronous `QuotaExceededError` during a protected-stage write (the transaction rejects and no partial stage is visible). This is a failure-path simulation, not a real browser quota-exhaustion test.
- Playwright tests use real browser IndexedDB in Chromium, Firefox and WebKit with pages sharing one origin. They race two tabs, test account isolation, expiry/takeover, stale-holder rejection, transaction abort and versionchange cleanup. A page-close/restart scenario closes the lease-owning page without release, opens a fresh page against the same database after expiry, verifies a higher fencing token, rejects the old proof, and accepts the new holder's protected write. This simulates loss of the tab context; it is not an operating-system process-kill test. A separate blocked-upgrade timing test was removed after it hung in Firefox; blocked-open handling remains a documented but not yet cross-browser-verified path.
- Latest exact-head pull-request CI (2026-12-06), commit `8d4825d9908db2b549198507cf84a2dd611df4a6`: migration recovery workflow [47645726848](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47645726848), durable IndexedDB outbox workflow [47645726990](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47645726990), and migration lease workflow [47645726871](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47645726871) all completed successfully. The lease workflow's unit and Chromium/Firefox/WebKit browser test steps passed. This is test evidence for this exact prototype commit, not production readiness.
- The quota regression test deliberately simulates a synchronous quota-style write failure. It does not establish behavior under actual browser quota exhaustion or eviction.
- CI is isolated and does not connect to Supabase or the SEM application sync loop.

## Explicit non-goals

No integration with PR #30's outbox, PR #32's migration state machine, sign-in, localStorage capture/archive, existing workspace data, Supabase, remote sync, deployment or publication. PR #30, PR #32 and this follow-up must remain Draft/unmerged until separate review and explicit authorization.
