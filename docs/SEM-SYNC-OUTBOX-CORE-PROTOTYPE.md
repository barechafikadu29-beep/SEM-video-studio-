# SEM Studio — Sync Outbox Core Prototype

**Status:** Isolated pure-logic prototype. It is not connected to browser storage, Supabase, or the live SEM workspace.

## Why an outbox is needed

A browser may go offline after a teacher edits a lesson script or content plan. The client must retain the exact operation and the last server revision it was based on. Retrying must not create duplicate writes, and an operation from one account must never be sent while another account is active.

## Operation contract

Each queued operation carries a unique idempotency key, authenticated account scope, record ID, explicit operation type (upsert or delete), server revision observed when the edit was made, immutable payload snapshot for upserts, lifecycle state, attempt count, and bounded diagnostic text.

## Lifecycle

1. **Enqueue:** reject malformed operations. Reusing an idempotency key with identical content is a no-op; reusing it with different content is an error.
2. **Claim:** only pending/retry operations for the currently active account may be claimed. Claiming increments the attempt count.
3. **Send:** the future adapter must call a server-authoritative compare-and-swap endpoint with account scope, record ID, idempotency key and expected revision. The server—not the browser—must verify membership and authorization.
4. **Acknowledge:** remove the operation only after a response matches account and record and returns a strictly higher revision.
5. **Retry:** transient failures return to retry without changing the original expected revision or payload.
6. **Block:** authorization, validation, or policy failures must be blocked for user/admin resolution, not retried indefinitely.

## Safety invariants

- The queue is partitioned by account; signing out must stop processing immediately.
- Never rewrite the expected revision merely to make a stale operation succeed.
- Never discard an operation on timeout; the server idempotency key must make an uncertain retry safe.
- A conflict response preserves the local payload and base snapshot for explicit resolution.
- Delete operations require server tombstones; hard deletion is not safe for offline clients.
- Browser local storage is not encrypted and is not a secure vault on shared devices.
- Client account IDs are routing metadata, not authorization. Supabase RLS and server-side checks remain mandatory.

## Deliberate limitations

This module is a pure in-memory decision helper. It does not persist an outbox, encrypt local data, create base snapshots, contact Supabase, authenticate users, implement a server idempotency ledger, or write/delete application records. It must not be wired into the prototype until the migration contract, RLS policy, server RPC, retry policy, and account-switch tests are implemented and reviewed.

## Verification

The Node test suite uses synthetic records only. It covers validation, idempotent enqueue, account-scoped claiming, acknowledgement checks, retry, blocking, and account isolation.
