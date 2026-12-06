# SEM Local Workspace Migration Recovery State Machine

## Status

**Isolated prototype only.** This document describes a pure transition model and its tests. It is not wired into the SEM application, browser storage, IndexedDB, sign-in, account activation, cloud sync, or Supabase. It performs no migration side effects.

## Purpose

The existing capture and archive helpers provide separate safety primitives. This state machine defines the order in which later adapters may report verified outcomes, and how an interrupted attempt can resume without silently changing accounts or skipping verification.

Implementation: `test-online/SEM-Studio-Online/sync-migration-recovery-state.cjs`.

Tests: `teacher-assistant-mvp/sem-sync-migration-recovery-state.test.cjs`.

## Required progression

1. **not_started → captured**: accept a stable, read-only capture result with a capture identity.
2. **captured → archived**: require the same capture identity, byte-exact archive verification, and explicit confirmation that the legacy source remains present.
3. **archived → workspace_prepared**: record the account-scoped workspace target. This transition records an adapter result; it does not create storage.
4. **workspace_prepared → workspace_verified**: require verification of the exact workspace key and the same account identity.
5. **workspace_verified → completed**: only then may an adapter report that a versioned completion marker was written.

The pure model does not itself prove that an adapter's evidence is truthful. A future integration must independently perform and verify each operation, then supply its result. A completion marker must never be written by an adapter before the state machine reaches `workspace_verified`.

## Recovery and account isolation

- Persisted state is validated before resuming.
- Resume requires the active account to exactly match the migration owner.
- Account switching cannot transfer or adopt a migration.
- A failure records a small allowlisted failure code while retaining the last verified stage.
- Retry clears the failure note but does not roll back verified stages or skip forward.
- Repeated identical verified events are idempotent.
- Established capture, archive and workspace identities cannot be silently replaced.
- State objects are frozen; transitions return new objects.

## Deliberate non-capabilities

This module does not access localStorage, IndexedDB, network, authentication, clocks, random generators, browser globals or application code. It does not create archive keys, prepare workspaces, write markers, delete legacy keys, transfer data, or authorize an account. It is not a lock and does not coordinate two tabs.

## Required follow-up before integration

A separate adapter and browser-level test plan must cover:

- crash/interruption after capture, archive copy, workspace write and verification;
- archive and workspace quota failures and storage eviction;
- two tabs attempting the same migration, including archive-key races;
- source changes between capture, archive and final verification;
- account switching during each operation;
- malformed and oversized legacy values;
- restart/retry without duplicating or overwriting an existing archive;
- marker write failure and proof that no marker exists before verification;
- storage read-back failures and inconsistent reads;
- concurrent attempts using the same migration ID but different account IDs.

The current localStorage archive helper uses multiple non-transactional operations. This state machine does not remove that time-of-check/time-of-use limitation. A future integration must use a reviewed coordination strategy and must not treat double reads as an atomic snapshot or archive as a durable backup guarantee.

## Release boundary

Do not connect this prototype to sign-in, account activation, existing direct Supabase sync, the IndexedDB outbox or production data without a separate review and explicit authorization. Do not delete the legacy source as part of this work. PR #30 remains Draft and unmerged.


## Persisted-state and replay hardening (2026-12-06)

The recovery state validator now applies the same 256-character limit used for incoming event identities to persisted account, migration, capture, archive, workspace and completion-marker identifiers. Persisted failure metadata is copied into a fresh two-field object and frozen, so callers cannot mutate nested failure details after validation.

Idempotent event replays now re-check their verification evidence before returning the existing state. A repeated capture must still assert stable/read-only capture; a repeated archive must still match the captured identity and assert byte-exact copy/source preservation; workspace verification must still match the account and prepared workspace; and a repeated completion marker must still report that the marker was written.

Regression coverage includes oversized persisted identity fields, nested failure-metadata immutability and invalid evidence on duplicate events. CI run [47642449763](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47642449763) passed all **26 Node tests** on code commit `60395e00466602a22486a5485654014080a9e2ee`.

This remains a pure isolated state machine. The hardening does not connect it to browser storage, sign-in, IndexedDB, the application sync path or Supabase.

## Stage-to-identity validation hardening (2026-12-06)

Persisted state validation now rejects identity fields that appear before their corresponding verified stage. Capture identity is forbidden before capture; archive identity is forbidden before archive verification; workspace identity is forbidden before workspace preparation; and completion-marker identity is forbidden until the state is completed. A completed state must contain a marker version, while every earlier stage must have a null marker version.

The validator also rejects unknown top-level state fields and requires persisted failure metadata to identify the current retained stage. This prevents a malformed or forged persisted record from claiming future-stage progress or carrying a failure attributed to a different stage.

Regression tests cover premature capture/archive/workspace/marker identities, missing completion marker, unknown state fields and mismatched failure-stage metadata. These are pure state-validation tests; they do not demonstrate durable storage or real adapter evidence.
