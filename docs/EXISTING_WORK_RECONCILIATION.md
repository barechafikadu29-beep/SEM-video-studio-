# Existing SEM Work — Reconciliation Notes

**Purpose:** prevent the MVP foundation work from overwriting, duplicating or misrepresenting an earlier prototype.

## What is confirmed in the current GitHub repository

The default branch currently contains the two uploaded archives:
- `SEM-Studio-Online.zip`
- `SEM-Video-Studio-Starter.zip`

The online archive inventory previously exposed an `index.html` and `README.txt`. This inventory alone does not prove that the prototype runs correctly or that all of its behavior has been reviewed.

The current default branch does not expose the path `test-online/SEM-Studio-Online/index.html` when queried through the GitHub file API. The same path was not found in the second accessible repository, `SEM-VIDEOS-`.

## Earlier development record that must be preserved and re-verified

Earlier SEM development notes describe a browser prototype at `test-online/SEM-Studio-Online/index.html` that:
- loads Supabase JavaScript v2 from jsDelivr;
- initializes Supabase using `SUPABASE_URL` and `SUPABASE_KEY`;
- includes Dashboard, Planner, Script Studio, Library, Approval and Settings sections;
- was reported to sync some user-owned content through Supabase;
- was reported to have four account-isolation / row-level-security policies checked;
- had sample drafts/episodes, while AI generation, translation, voice/video production, large uploads and social publishing were not connected.

These are historical development notes, not a fresh independent verification of the current repository or live Supabase project. Do not silently discard them, but do not treat them as verified production capabilities either.

## Required reconciliation before selecting a foundation

1. Locate the exact prototype source that produced the earlier Supabase-connected demo. It may be an uncommitted local copy, a different branch, a ZIP version or another project location.
2. Compare its files and behavior with the `SEM-Studio-Online.zip` archive and the current GitHub default branch.
3. Identify which Supabase project is used, which tables and policies exist, and whether the app uses real authentication or only a public/anonymous key.
4. Confirm that row-level security is enabled and test cross-user access with two separate test accounts. A policy existing is not proof that all tables, storage buckets or API paths are secure.
5. Check whether the two sample drafts are stored in the cloud or only in browser storage, and whether backup import/reset can replace or delete user data.
6. Never put a Supabase service-role key or other privileged secret in browser code, Git history or a public repository. A browser app may use a publishable/anon key only when server-side RLS and least-privilege policies are correctly enforced.
7. Preserve the original prototype and database before any schema migration, reset or import. Use a separate test project or isolated test data for destructive tests.

## Decision rule

Do not rebuild or replace the prototype until the comparison is complete. Reuse sound components where they are maintainable and secure; isolate or replace only parts that fail documented tests. Keep a dated inventory and record each decision.

## Current conclusion

The project has useful prototype and planning history, but the precise source of truth is not yet reconciled across the current GitHub repository, uploaded archives and earlier Supabase-connected demo. This is a Phase 0 blocker for choosing the production architecture, not a reason to abandon prior work.

## Newly confirmed current-main prototype

A source file is present on the current default branch at `teacher-assistant-mvp/index.html` (blob SHA `0535b9a04eef4edabba06bff4e671983478f4cb1`). Its own visible notice says it does not sync to SEM cloud, generate AI content or publish.

Source inspection confirms:
- It is a standalone HTML/CSS/JavaScript page.
- Lesson plans are saved in browser `localStorage` under `sem_teacher_plans_mvp_v1`.
- It provides local JSON export and import, print, edit and delete.
- It includes lesson context, objectives, prior knowledge, materials, teacher-chosen approach, activities, differentiation, formative assessment and reflection.
- It offers English, Afaan Oromoo, Amharic and Tigrigna as language choices.
- It does not implement account login, multi-user workspaces, cloud persistence, server-side authorization, AI generation, media rendering or publishing.

A source review also found that the current-main renderer interpolated imported plan IDs into inline JavaScript handlers. A targeted fix has been submitted as draft PR #4; it is not merged and still needs browser regression tests. Do not treat the fix as deployed.

## Reconciliation conclusion

The current-main lesson planner is a local-only teacher-assistant prototype. The earlier notes describing a six-section Supabase-connected SEM Studio may refer to another version or project. They must be located separately and compared. Do not describe the current-main local planner as cloud-synced, and do not assume the historical Supabase prototype is available in this repository until its exact source and database are verified.
