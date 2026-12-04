# Disposable SEM sync server-contract prototype

**Test-only PostgreSQL 17 experiment. Do not deploy or apply to the linked Supabase project.**

This directory tests a candidate server-side contract without a paid Supabase branch or access to production data.

## Files

- `disposable-contract.sql` — exact disposable copies of the four audited SEM tables, owner-scoped RLS policies, private revision/tombstone/receipt tables, and a narrowly granted public `SECURITY INVOKER` RPC wrapper over a private `SECURITY DEFINER` implementation.
- `run-contract-tests.sql` — sequential authorization, idempotency, revision, tombstone, and privilege assertions.
- `run-concurrency-tests.sh` — concurrent duplicate-operation and compare-and-swap race checks.
- `../../../.github/workflows/check-sem-sync-server-contract.yml` — GitHub Actions workflow using an ephemeral PostgreSQL 17 service container.

## Verified behavior

The CI proof currently checks:
- authenticated identity is derived from simulated `auth.uid()`, not client owner fields;
- one immutable operation can be replayed, while changed content under the same operation ID is rejected;
- stale expected revisions fail without committing a receipt;
- fixed table-specific insert/update/delete branches exercise all four disposable SEM table copies under owner-scoped RLS;
- the disposable PostgreSQL major version is pinned to 17 to match the connected Supabase project's PostgreSQL 17 engine;
- legacy rows without revision state are blocked until an explicit simulated revision backfill;
- both private revision and receipt tables have forced owner-scoped RLS, including for their table owner;
- deletes retain a tombstone and prevent stale resurrection;
- two owners can use the same record ID without sharing records;
- anonymous users cannot execute the RPC;
- only authenticated callers have the private-schema usage and execution needed by the public invoker wrapper; anonymous callers cannot access it;
- neither client role has direct privileges on the four SEM tables or private metadata tables; the internal validator and digest helper are restricted to the non-login owner;
- the function owner is non-login, non-superuser and does not bypass RLS;
- the function owner has only the intended table DML privileges and is constrained by owner-scoped RLS;
- clients cannot read private revision/receipt metadata or directly mutate the SEM tables;
- the function owner does not retain `CREATE` on the exposed `public` schema;
- concurrent duplicate requests produce one applied and one replayed response;
- concurrent distinct operations with the same expected revision produce one winner and one conflict.

## Payload and envelope validation

The prototype now has explicit, fixed field allowlists for each record type, based on the current read-only schema inventory:

- `sem_scripts`: `title`, `category`, `language`, `format`, `script_text`, `status`
- `sem_content_plans`: `title`, `platform`, `language`, `planned_date`, `status`, `notes`
- `sem_media_assets`: `title`, `media_type`, `language`, `file_url`, `notes`
- `sem_approval_items`: `title`, `content_type`, `language`, `status`, `scheduled_for`, `notes`

Only string-valued fields (or null where the audited production column is nullable) are accepted in this prototype; `title` is required and non-empty; the two audited status checks are enforced; date/time fields are parsed by PostgreSQL; unexpected payload and operation-envelope keys are rejected. A verbose read-only metadata inspection confirmed the actual current column types, nullability, defaults and status checks. The prototype applies the known defaults and status constraints in the disposable table copies, but does not reproduce production triggers, all possible constraints, or legitimate application-specific payload variations; reconcile these before any production design. It is not evidence that these fields alone constitute a complete application schema.

## Important limitations

This is not a Supabase integration test. It simulates `auth.uid()` from a PostgreSQL session setting and uses disposable copies of the four current SEM table structures. It does not test real Supabase JWT verification, PostgREST dispatch/schema exposure, production RLS/grants/default privileges, migration/backfill against existing production rows, actual browser client integration, or approval workflows. The RPC is a candidate architecture experiment, not an approved design.

The real app still uses direct Supabase upserts/deletes. The IndexedDB outbox remains disconnected. Do not enable this RPC alongside direct writes: a single authoritative write path and a reviewed migration/cutover are mandatory before any integration.

Run locally only in a disposable PostgreSQL database with a role allowed to create roles and schemas:

```sh
psql --set ON_ERROR_STOP=1 --file run-contract-tests.sql
PGPASSWORD=... PGHOST=localhost PGUSER=postgres PGDATABASE=sem_contract_test bash run-concurrency-tests.sh
```


## Latest CI evidence (2026-12-04)

[Run 47332699797](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47332699797) passed on PostgreSQL 17.12. The job completed both the sequential contract assertions and independent-session concurrent idempotency/CAS race tests. This validates the disposable candidate harness only; it does not validate Supabase JWT verification, PostgREST RPC dispatch, production grants/default privileges, production data backfill, or the application's full real payloads. Keep this SQL test-only and do not deploy it.

## Latest exact-HEAD CI rerun (2026-12-04)

On commit `e0ce9019eb417291cc6b572f2353ed3cc7597634`, the PostgreSQL 17 disposable contract [47336355794](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355794), outbox core [47336355829](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355829), session fence [47336355806](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355806), and IndexedDB unit plus Chromium/Firefox/WebKit browser suite [47336355857](https://github.com/barechafikadu29-beep/SEM-video-studio-/actions/runs/47336355857) all completed successfully. This evidence applies to the isolated prototype only and does not validate real Supabase JWT/PostgREST behavior or authorize deployment.
