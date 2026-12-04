# SEM Studio — Legacy Workspace Import Consent

**Status:** Prototype safeguard on a draft feature branch

## Problem

The earlier prototype automatically assigned an unowned browser-local workspace to the first account that signed in on that browser. On a shared device, those drafts might have been created by another person.

## New behavior

When an account signs in and an unowned legacy workspace exists:

1. SEM asks whether the user wants to import the old workspace into the signed-in account.
2. If the user agrees and the JSON is a valid SEM workspace, the data is copied into that account's scoped local-storage key and the owner marker is set.
3. If the user declines, SEM starts a fresh account workspace and moves the legacy JSON into an archive key scoped to that account. The shared legacy key is removed so another account on the same browser is not offered or shown that archive.
4. The account can export its archived legacy workspace from Settings and then use the existing backup-import flow if it later chooses to merge those records.
5. Invalid legacy JSON is archived rather than claimed or discarded.

## Account separation

- Existing scoped workspaces are restored by account ID.
- A different account with no workspace receives the sample workspace.
- A legacy archive is keyed by the account that declined the import.
- Signing out hides the legacy-export control.

## Limitations and follow-up

This is a browser-local data migration safeguard, not a replacement for server-side authorization. Local storage is not encrypted and should not be treated as a secure vault on a shared operating-system profile. Supabase RLS remains the server-side row boundary.

The current browser `confirm()` prompt is intentionally simple for the prototype. Replace it with an accessible in-app dialog before broad release, with clear explanations and keyboard/screen-reader testing.

Exporting an archive does not delete it. The user can preserve a backup before any future archive cleanup control is added.

## Verification

The isolated Node tests use synthetic local-storage data and exercise consent, decline/archive, invalid JSON preservation, account switching, returning to an account, and account-scoped export availability. They do not sign in to Supabase or access live user data.
