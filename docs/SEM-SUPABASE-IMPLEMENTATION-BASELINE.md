# SEM Studio — Supabase Implementation Baseline

**Snapshot date:** 2026-12-04  
**Environment:** SEM Studio Supabase project, PostgreSQL 17  
**Method:** Read-only schema, policy, index, migration-history and project-advisor inspection  
**Status:** Engineering snapshot; not a security certification

## 1. Scope and safety

This review inspected database metadata only. It did not read script contents, user emails, passwords, tokens or other personal record content. The reported row counts are metadata snapshots and can change.

No table, policy, grant, extension, setting, record, migration or production configuration was changed.

## 2. Current application tables

Four tables were present in the `public` schema. Row counts below are the values returned at the time of review.

| Table | Rows at review | Important fields | Sync implication |
|---|---:|---|---|
| `sem_scripts` | 2 | `id`, `user_id`, `title`, `category`, `language`, `format`, `script_text`, `status`, `created_at`, `updated_at` | Has `updated_at`, but no database trigger was found to make it server-authoritative |
| `sem_content_plans` | 0 | `id`, `user_id`, `title`, `platform`, `language`, `planned_date`, `status`, `notes`, `created_at` | No `updated_at` or revision field |
| `sem_media_assets` | 0 | `id`, `user_id`, `title`, `media_type`, `language`, `file_url`, `notes`, `created_at` | No `updated_at` or revision field |
| `sem_approval_items` | 0 | `id`, `user_id`, `title`, `content_type`, `language`, `status`, `scheduled_for`, `notes`, `created_at` | No `updated_at` or revision field |

All four tables use UUID primary keys and have a `user_id` foreign key to `auth.users(id)` with `ON DELETE CASCADE`.

The scripts table restricts status to `Draft`, `Needs review` and `Approved`. The approval-items table restricts status to `Needs review`, `Approved` and `Changes requested`.

## 3. Row-level security and policies

RLS was enabled on all four tables. Each table had one permissive `FOR ALL` policy targeted to the `authenticated` role:

- `USING ((select auth.uid()) = user_id)`
- `WITH CHECK ((select auth.uid()) = user_id)`

This provides per-user row ownership for the current prototype. It is not the future SEM multi-workspace authorization model: it does not yet represent school memberships, contextual roles, guardian relationships, tutor relationships or workspace-scoped delegation.

No triggers were found on these four tables.


### Read-only role simulation

Two read-only transactions were run against the four tables:

- Under the `anon` database role, all four table counts returned zero.
- Under the `authenticated` role with a synthetic, non-existent user UUID, all four table counts returned zero.

Both transactions were rolled back. This confirms the current policies deny row visibility to an unauthenticated role and to an authenticated identity that owns none of the existing rows. It does not replace an end-to-end test using two real disposable Auth users through the Data API, and it does not certify every write or delete path.


## 4. Indexes

The database had these application indexes:

- Primary-key indexes on each table's `id`.
- `sem_scripts(user_id, updated_at DESC)`.
- `sem_content_plans(user_id, planned_date)`.
- `sem_media_assets(user_id, created_at DESC)`.
- `sem_approval_items(user_id, created_at DESC)`.

The Supabase advisor reported the approval-items index as unused at the time of review. Because the table had zero rows and may be intended for a later feature, do not drop it without confirming product use and observing workload over time.

## 5. Migration and source-control alignment

Supabase reported one applied migration:

- Version: `20261130084254`
- Name: `create_sem_studio_core_tables`

The inspected `sem-development` repository branch did not contain a `supabase/` directory or a matching migration file. The exact SQL statement was recovered read-only from the applied migration-history row and restored on this review branch at:

`supabase/migrations/20261130084254_create_sem_studio_core_tables.sql`

The restored file was compared with the recorded `statements[0]` value: the SQL content matches exactly after trimming the single leading newline stored by the migration runner. This is source-control recovery only; the migration was not reapplied and the live database was not changed. The remote migration-history row has a null `rollback` value, so no recorded rollback SQL was available in that history row.

Before any future schema evolution, verify the restored migration against a clean disposable database and reconcile the repository's migration history with the remote history. Do not push a guessed or reconstructed migration over the live project.

## 6. Grants and exposed API context

The database catalog showed broad default table grants for `anon`, `authenticated` and `service_role` on these public tables. The row policies themselves are targeted to `authenticated` and enforce `auth.uid() = user_id`.

Supabase documents that RLS protects rows while SQL grants control which roles can reach relations. Default public-schema grants can be part of Supabase's standard setup; their presence alone does not prove an anonymous user can read another user's rows through the Data API. Review the Data API exposure and effective role behavior before changing grants.

The `pg_graphql` extension was available but not installed in this project at the time of review. No GraphQL introspection exposure finding was returned by the project security advisor.

Do not change grants based only on this snapshot. Any future grant change must be tested against the actual Data API, RLS policies, app behavior and intended anonymous/public features.

## 7. Supabase advisor findings

The project security advisor returned one warning:

- **Leaked Password Protection Disabled.** Supabase Auth's compromised-password screening was disabled at review time. Review the Auth password-security setting and enable it as part of the security-hardening checklist, after confirming the intended sign-up experience.

The performance advisor returned one informational finding:

- **Unused index:** `sem_approvals_user_created_idx` on `sem_approval_items`. Confirm future feature usage before considering removal.

The security, performance and health checks reported complete status. This is an advisor snapshot, not a full penetration test or security audit.

## 8. Implications for conflict-safe synchronization

The live schema confirms the sync proposal's main concern:

1. Scripts have `updated_at`, but no trigger was found to enforce a server-owned timestamp; the current client supplies the value.
2. Plans and media have no `updated_at`.
3. Approval items also have no common revision metadata.
4. There is no shared revision token or deletion-tombstone field in these tables.
5. The current per-user RLS policy is not a substitute for conflict detection or a durable offline outbox.

The next sync design should therefore be additive and staged:

- preserve existing IDs and rows;
- capture the current schema and policies in version control first;
- define a server-authoritative revision/concurrency token for each synchronized record type;
- define tombstone and retention semantics before implementing synchronized deletion;
- preserve local and remote versions when a conflict is detected;
- test account switching, retries, partial failures and two-device edits in a disposable project.

Do not add columns, triggers, functions, policies or migrations to the live project as part of this review.

## 9. References

- [Supabase Row Level Security guide](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
- [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
