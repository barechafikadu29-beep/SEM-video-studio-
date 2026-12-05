# SEM Supabase Least-Privilege Remediation Plan

**Status:** draft for review only — NOT APPLIED.
**Audit date:** 2026-12-04.
**Project:** `sem-studio` (`ykqlyojahonwfwqkxydq`).
**Scope:** only the four existing SEM application tables in `public`; do not change Supabase-managed schemas.

## Verified current state

A read-only catalog inspection found:

- `sem_scripts`, `sem_content_plans`, `sem_media_assets`, and `sem_approval_items` all have RLS enabled.
- Each has one `FOR ALL TO authenticated` owner policy with both `USING` and `WITH CHECK` equivalent to `auth.uid() = user_id`.
- Direct grants to both `anon` and `authenticated` include CRUD and additional table privileges: `TRUNCATE`, `TRIGGER`, `REFERENCES`, and `MAINTAIN`.
- `has_table_privilege` confirms `anon` and `authenticated` have the `TRUNCATE` privilege on `sem_scripts`.
- Public-schema default privileges for both `postgres` and `supabase_admin` grant table privileges and function `EXECUTE` to `anon` and `authenticated`.
- There are currently no functions in the `public` schema.
- No `PUBLIC` table grants were found on the four SEM tables.
- The audit also surfaced default privileges in other schemas (including Supabase-managed schemas). Those are explicitly out of scope and must not be changed as part of this SEM remediation.

## Risk interpretation

RLS currently limits ordinary row-level operations to authenticated users whose `user_id` matches `auth.uid()`. This is a meaningful control, and the audit did not establish an anonymous row-read bypass.

However, grants and RLS are separate controls. RLS does not filter `TRUNCATE`, and the current broad grants are unnecessary for the SEM browser application's expected CRUD behavior. Broad default privileges also create a risk that a future public RPC becomes callable by roles that were not intended to use it.

A table privilege in PostgreSQL does not by itself prove that a particular PostgREST endpoint exposes that SQL operation. The finding is a least-privilege weakness and an elevated-impact path if a SQL execution or privileged-function path is introduced; it is not evidence that a public exploit has occurred.

## Proposed target permissions

For these four tables only:

- `anon`: no table privileges.
- `authenticated`: `SELECT`, `INSERT`, `UPDATE`, `DELETE` only, still constrained by the existing RLS owner policy.
- `service_role`: preserve existing server-side privileges; never place its key in browser code.
- No client role receives `TRUNCATE`, `TRIGGER`, `REFERENCES`, or `MAINTAIN` unless a separately documented requirement proves it necessary.

For future objects created in `public` by the known object-creating roles (`postgres` and `supabase_admin`):

- Stop automatically granting broad table privileges to `anon` and `authenticated`.
- Stop automatically granting function `EXECUTE` to `anon` and `authenticated`.
- Grant only the minimum privileges required for each explicitly reviewed object.
- For any future SECURITY DEFINER RPC: pin `search_path`, schema-qualify references, derive ownership from `auth.uid()`, validate every input and never trust client-supplied `accountId`.

**Important PostgreSQL default-privilege nuance:** per-schema default privileges are additive to global defaults. A per-schema `REVOKE EXECUTE ... FROM PUBLIC` cannot remove the built-in/global `PUBLIC EXECUTE` grant. If the project must avoid changing global defaults, the safer narrow pattern is to create each future function and revoke unintended EXECUTE privileges from `PUBLIC`, `anon`, and `authenticated` in the same transaction, then grant only the intended role(s). Per-schema revokes can still remove matching schema-specific grants to `anon` and `authenticated`. See the [PostgreSQL ALTER DEFAULT PRIVILEGES documentation](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html).

Before implementation, inspect effective default privileges (global and per-schema) for all object-creating roles and confirm all roles that create objects in `public`. Do not change global defaults or Supabase-managed schemas as a shortcut.

## Safe implementation sequence

1. Export and review the current grants, default privileges, policies, and application call paths.
2. Test the proposed migration on a disposable Supabase project with the same schema and roles.
3. Apply table-level revokes and minimum authenticated CRUD grants in one reviewed migration; preserve service-role access.
4. Adjust only the relevant `public`-schema default privileges for each confirmed object-creating role.
5. For each future RPC, explicitly set function-level EXECUTE grants rather than relying on defaults.
6. Run automated database tests for anonymous denial, authenticated owner allow, authenticated cross-account deny, and every operation (select/insert/update/delete). Verify no client role can truncate.
7. Re-run catalog checks and compare against the intended permissions.
8. Keep a rollback migration and maintenance window plan. Only then request explicit approval to apply to the live project.

## Required tests

- Anonymous role cannot select, insert, update, delete, or truncate any SEM table.
- Authenticated owner can perform only the intended CRUD operations.
- Authenticated user A cannot read or modify user B's rows.
- Authenticated and anonymous roles cannot truncate the tables.
- Newly created public functions are not executable by unintended roles; test the actual effective privileges, including global `PUBLIC EXECUTE`, not just per-schema defaults.
- The intended server-only role retains the required access.
- Existing SEM app login, read, create, edit, delete and approval workflows continue working.

## Non-actions

This file is a review plan only. No SQL has been run to change grants, default privileges, functions, RLS policies, schemas, or data. Do not apply it automatically.