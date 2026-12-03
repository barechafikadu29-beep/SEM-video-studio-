# SEM Studio MVP Verification Plan

**Version:** 0.1  
**Date:** 2026-12-03  
**Target branch:** `sem-development`

This checklist is for the current early-stage SEM Studio prototype. Run against a disposable test account and test data first. Do not use real student records or private school data during testing.

## 1. Authentication and account separation

- [ ] Create a new test account and confirm the email if confirmation is enabled.
- [ ] Sign in and verify the workspace loads.
- [ ] Create one test script, one content plan and one media metadata record.
- [ ] Sign out and sign back in; verify all three records return.
- [ ] Sign in with a second test account in the same browser; verify the first account's local records do not appear.
- [ ] Create a record in account two, sign out, then sign back into account one; verify the workspaces remain separate.
- [ ] Confirm that unauthenticated users cannot access the workspace UI or another user's rows.

## 2. Cloud synchronization

- [ ] Save a script and confirm the status indicator changes to **Cloud synced**.
- [ ] Save a content plan and confirm it appears after refresh/sign-in.
- [ ] Save a media metadata record and confirm it appears after refresh/sign-in.
- [ ] Temporarily disconnect the network, make a local change, reconnect and confirm sync can be retried.
- [ ] Confirm a sync error is visible and is not presented as a successful cloud save.

## 3. Backup export and import

- [ ] Export a workspace backup and confirm a valid JSON file is downloaded.
- [ ] Make a second backup copy before testing import.
- [ ] Import the backup into the same test account and confirm existing cloud records remain.
- [ ] Import a backup containing an additional record and confirm it is merged.
- [ ] Import malformed JSON and confirm the app rejects it without changing existing data.
- [ ] Simulate a network failure during import sync; confirm local records remain and cloud records are not deleted.
- [ ] Verify the cloud status indicator before closing the browser.

## 4. Approval workflow

- [ ] Submit a draft for review.
- [ ] Change its status to Approved.
- [ ] Return it to Draft.
- [ ] Confirm that status changes do not publish anything to external platforms.
- [ ] Confirm the UI clearly states that approval is internal review only.

## 5. Interface and accessibility

- [ ] Test dashboard, planner, script editor, media library, approval and settings pages.
- [ ] Test a desktop browser and a narrow mobile viewport.
- [ ] Check keyboard navigation, visible focus, labels, readable contrast and error messages.
- [ ] Check that long titles, multilingual text and large scripts do not break the layout.
- [ ] Check date/time display and calendar behavior.

## 6. Security and operations

- [ ] Confirm RLS remains enabled on all exposed SEM tables.
- [ ] Confirm every user-owned table has ownership checks for both row access and row writes.
- [ ] Enable Supabase leaked-password protection.
- [ ] Confirm only a publishable key is present in browser code; no secret/service-role key is present.
- [ ] Confirm private portraits, student images, voice recordings and school records are not committed to the public repository.
- [ ] Confirm backups and rollback instructions exist before future schema changes.

## 7. Release gate

Do not label the prototype production-ready until:
- all critical authentication, ownership, backup/import and sync tests pass;
- the Supabase security warning is resolved;
- a live deployment smoke test is completed;
- a rollback path is documented;
- privacy, child-safeguarding and country-specific operating requirements are reviewed.

## Current test status

The database schema, row counts, RLS enablement and ownership policies were inspected on 2026-12-03. Source-level checks confirmed the account-scoped storage and non-destructive import changes were saved to GitHub. The interactive browser tests above have **not** yet been run; they require a live browser session and test accounts.
