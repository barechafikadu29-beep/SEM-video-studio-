# SEM Migration Lease Arbitration Protocol

## Status

Pure decision prototype only. It does not create a lock, access browser storage, or coordinate tabs by itself.

## Why a lease is needed

Two tabs can both observe an absent localStorage archive key and then interleave writes. A read-then-write sequence is not an atomic lock. The migration recovery state machine does not solve this race.

## Required adapter transaction

A future adapter must store one lease record per account in IndexedDB and perform the following in a single readwrite transaction on the same object store:

1. Read the account's current lease record.
2. Call the pure decision function with the record and the current request.
3. Write the returned record only for `acquired`, `renewed`, or `released`.
4. Await transaction completion; do not treat a successful request callback as a committed transaction.
5. If the transaction aborts, treat the claim/renew/release as failed and retry from a fresh read.

The account-scoped key and accountId inside the record must agree. The adapter must not split the read and write across transactions, tabs, or localStorage.

## Fencing

Every newly acquired lease receives a strictly increasing integer `fence`. Release preserves `lastFence`; reacquisition increments it. Every migration side effect in a future adapter must check the current holder, migration ID, account ID, fence and unexpired lease in the same transaction that performs the protected write. A stale tab must not be allowed to complete a stage after a newer holder takes over.

A fencing token only protects writes that validate it. It does not stop stale JavaScript from running, and it is not an authentication or authorization credential.

## Lease rules

- One active lease per account, regardless of migration ID.
- An unexpired lease is busy for all other tabs.
- Repeating acquire by the same tab and migration is idempotent and does not extend expiry.
- Renewal requires exact account, migration, holder, fencing token and an unexpired lease.
- Expired leases cannot be renewed or released by their former holder.
- A new acquisition after expiry/release increments the fencing token.
- Lease durations are bounded (1 second to 120 seconds); caller supplies time.
- Malformed records, account mismatches and fencing-counter exhaustion fail closed.

## Implementation and tests

- `test-online/SEM-Studio-Online/sync-migration-lease.cjs`
- `teacher-assistant-mvp/sem-sync-migration-lease.test.cjs`

These tests verify decision rules only. They do not prove IndexedDB transaction atomicity or browser multi-tab behavior.

## Required browser tests before integration

- Two tabs race to acquire an empty account lease; exactly one transaction commits as acquired.
- Competing migration IDs for one account remain mutually exclusive.
- Lease expiry permits takeover with a higher fence.
- The former holder cannot perform a protected write after takeover.
- A transaction abort during claim/renew/release does not produce a local success state.
- Account switch cannot reuse another account's lease.
- Tab crash leaves a lease that expires and can be safely reclaimed.
- Clock skew/backward clock behavior is explicitly bounded; do not trust untrusted wall-clock input for authorization.
- Storage quota, blocked upgrades, versionchange and browser shutdown are handled fail-closed.

Do not integrate this protocol into sign-in, production sync, or migration side effects until a real IndexedDB adapter and browser race tests pass review. PR #30 and PR #32 remain Draft and unmerged.
