# ADR 0002: Offline workspace and synchronization boundaries

- **Status:** Proposed
- **Date:** 2026-12-06
- **Decision owners:** SEM product owner and engineering reviewer
- **Scope:** teacher drafts, media projects and school workspace synchronization

## Context

Teachers may work with unreliable connectivity and need to retain drafts. Browser storage is useful but can be cleared, evicted, corrupted or unavailable. Multiple tabs/devices can edit the same records. A local lease or account partition cannot establish server authority.

The repository contains isolated IndexedDB outbox, workspace, migration recovery and lease prototypes. They are not production-integrated. The current direct Supabase write path must remain distinct until a reviewed cutover plan exists.

## Proposed decision

1. Persist user edits locally before attempting network synchronization. Show clear states for saved locally, pending, syncing, synced, conflict, blocked and failed.
2. Never claim browser storage is permanent or a substitute for export/backup. Provide user-visible export and recovery guidance.
3. Every queued operation has a stable operation ID and immutable request identity. Retries reuse the same operation ID and request fingerprint.
4. The server enforces idempotency and compare-and-swap/revision checks atomically with the mutation and receipt.
5. Deletes are explicit tombstones/operations. Never infer deletion from absence in a collection snapshot.
6. Acknowledgements must match operation ID, authenticated owner/tenant, record identity, operation type, expected revision and resulting outcome before pending work is cleared.
7. Conflicts are surfaced for human resolution unless a narrow, reviewed merge policy proves that edits are disjoint and safe. Never silently rebase revisions client-side.
8. A browser lease/fencing token may coordinate local tabs, but cannot authorize a server mutation or replace server-side revision checks.
9. Sign-out/account switching fences stale requests and makes pending-work consequences visible. Do not silently discard unsynced edits.
10. Backup import validates the complete file before changing memory or local storage, requires explicit confirmation and preserves the local copy if cloud sync fails.
11. Keep prototypes isolated from production until the release gates below pass.

## Required verification before integration

- Multi-tab claim/lease races, stale acknowledgements and crash/restart recovery.
- Offline/reconnect, duplicate delivery, lost response, retry and idempotent replay.
- Same-record concurrent edits and deletes, tombstone anti-resurrection and revision conflicts.
- Account switch/sign-out during reads, writes and deletes.
- Storage open failure, transaction abort, quota-style write failure, reload and browser restart.
- Chromium, Firefox and WebKit tests for supported browser behavior.
- Disposable server/database tests proving atomic CAS, idempotency receipts, tenant ownership and delete semantics.
- Real API authorization tests and reviewed production migration/rollback plan.
- Clear user-facing unsynced-data export and recovery guidance.

## Consequences

- The design is more explicit and requires server contract work before reliable cross-device sync.
- Some conflicts will require human intervention rather than automatic overwrite.
- Browser-local durability remains best-effort; backups and recovery remain necessary.
- No current prototype is approved for production integration by this ADR.

## Alternatives rejected

- **Last-write-wins without version checks:** rejected because it can destroy teacher work.
- **Delete by snapshot absence:** rejected because incomplete snapshots can erase valid records.
- **Client-only leases as distributed locks:** rejected because device clocks and client state are untrusted.
- **Automatic revision rebasing:** rejected because it can conceal semantic conflicts.
