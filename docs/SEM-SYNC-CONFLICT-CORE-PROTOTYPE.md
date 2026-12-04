# SEM Studio — Sync Conflict Core Prototype

**Status:** Isolated pure-logic prototype; not connected to the application or database.

## Purpose

This module defines a conservative decision contract for comparing a local edit with its last acknowledged base and the current server copy. It is intended to be integrated only after server-authoritative revisions and durable local base snapshots exist.

## Contract

- Each acknowledged record has a base snapshot and a server revision.
- The server revision is a non-negative, monotonically increasing integer.
- If only the local copy changed, return `ready-to-save` with the current remote revision as the compare-and-swap expectation.
- If only the remote copy changed, accept the remote copy.
- If both copies changed, preserve base, local and remote versions as a conflict. The prototype does not automatically merge even disjoint field edits.
- If one side deleted while the other side changed, preserve a conflict.
- If both sides deleted, return `already-deleted`.
- If a remote response is older than the base revision, reject it as stale.
- If remote content changed without a revision increment, flag a revision-contract violation.

## Deliberate limitations

This module does not:

- read or write Supabase;
- assign or increment revisions;
- persist a local outbox or base snapshots;
- perform authorization or account isolation;
- implement tombstone retention or cleanup;
- choose a conflict winner or merge user content;
- alter the SEM Studio browser prototype.

The caller must implement a server-side compare-and-swap write and must preserve conflict copies until the user or an authorized policy resolves them.

## Verification

The Node test suite uses synthetic JSON records and covers local-only changes, remote-only changes, same-field and disjoint-field conflicts, local/remote deletions, stale responses, revision violations and new records. No live data is used.
