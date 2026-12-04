# SEM Studio Application Session-Switch Integration Test Plan

**Status:** design/test plan only — not integrated into the app and not authorization to change live services.
**Target:** the existing browser application in `test-online/SEM-Studio-Online/index.html`, which currently uses direct Supabase reads/upserts and account-scoped localStorage.
**Purpose:** prove that sign-out, account switching, and delayed asynchronous callbacks cannot mix local workspace data or let an old session update the new session's UI/workspace.

## 1. Current implementation facts

- The app tracks `currentUser`, `activeStorageKey`, and a `syncBusy` flag in the page script.
- Local workspaces use `semStudioV1:<user-id>` keys after sign-in.
- `syncCurrentData()` directly upserts scripts, content plans, and media assets to Supabase.
- `loadCloud()` asynchronously reads the current user's remote rows and merges them into the in-memory workspace.
- The sign-out click handler calls Supabase sign-out and then resets the in-memory user/storage selection.
- The new `sync-session-fence.cjs` is an isolated primitive with five passing tests, but the app does not import or use it yet.
- These observations do not establish that races are exploitable; they identify behaviors that must be tested before integrating the durable outbox.

## 2. Required lifecycle behavior

1. Every authenticated session has a monotonically increasing local generation and a captured user ID/storage key.
2. Starting sign-out or account replacement fences the old generation immediately. Old callbacks must not mutate the current workspace, current user's UI status, or new session state.
3. Stop scheduling new remote sync work while a session transition is in progress. Local edits must remain saved to the outgoing account's own local key.
4. Wait for already-dispatched old-session requests to settle before calling sign-out or activating a different account, unless a separately reviewed cancellation/abort strategy proves safe.
5. A delayed `loadCloud()` response must be discarded if its captured session generation is no longer current; it must never merge Account A data into Account B's in-memory workspace.
6. Only after the old session has drained may the app activate the new authenticated user and load that user's scoped local and cloud data.
7. A network failure during drain must be visible and must not silently transfer unsynced work to another account.
8. The client-side fence is a UI/workflow safeguard, not authorization. Supabase RLS and server-side ownership checks remain authoritative.

## 3. Deterministic integration test matrix

| Scenario | Controlled setup | Required assertion |
|---|---|---|
| Sign-out during upsert | Pause a mocked Supabase upsert promise, click sign-out | New work is paused; sign-out does not complete before the old request settles; no old callback updates signed-out UI afterward |
| Switch A to B during upsert | Hold Account A request, initiate switch | B cannot activate until A's tracked work settles; A's request uses A's captured data and identity |
| Delayed A cloud read | Hold `loadCloud()` response for A, switch to B, then resolve A | A response is discarded; B's in-memory data and rendered UI contain no A-only marker |
| Delayed A upsert completion | Hold A upsert, begin sign-out, then resolve it | Completion may update A's durable local sync status only while A remains selected; it cannot overwrite signed-out/B status |
| Save while transition drains | Begin sign-out with pending request, edit local workspace | Edit persists under A's local storage key; no new A network request starts after fence; no data is written under B's key |
| B workspace activation | Seed distinct A and B local/cloud records | B sees only B data; returning to A restores A data |
| Failed request during drain | Reject held A request | Error is surfaced and A's unsynced local work remains; B is not activated with A's pending work |
| Double sign-out | Trigger two sign-out actions while one drain is pending | One orderly transition; no duplicate sign-out race or premature storage reset |
| Sign-in while sign-out pending | Attempt B sign-in while A drains | B activation is serialized after A's drain |
| External auth/session change | Simulate auth token/session replacement outside the button | Old generation is fenced and reinitialized from verified session; stale callbacks cannot cross over |
| Browser reload during transition | Reload with pending local changes | No data loss; local A workspace remains recoverable; next authenticated session loads only its own key |
| Offline transition | Disconnect network with pending sync work | Local data remains intact; transition policy is explicit; no silent queue transfer or false “synced” status |

## 4. Test harness requirements

- Use Node's built-in test runner with a minimal DOM/storage harness, or Playwright with request promises controlled by deferred gates.
- Stub Supabase methods; never call the live project in these tests.
- Give Account A and B unique sentinel content strings and assert both storage keys and rendered/in-memory state after every transition.
- Assert call order (pause -> drain -> signOut -> activate -> load) using an event log.
- Test both success and rejection of pending requests.
- Assert that stale callbacks cannot change the visible cloud status or auth message for the new session.
- Keep timing deterministic with deferred promises; do not rely on arbitrary sleeps.
- Include a test for the case where an already-dispatched HTTP request cannot be cancelled. The policy must be to drain before changing the Supabase auth session, not to pretend a local generation token cancels server work.

## 5. Exit criteria

- All deterministic scenarios above pass against the actual application functions or a faithful harness that executes those functions.
- The session-fence primitive is wired into the app only after the tests are in place and reviewed.
- The IndexedDB outbox remains disconnected until this lifecycle suite passes.
- Server ownership/RLS tests in `SEM_SYNC_SERVER_CONTRACT_TEST_PLAN.md` pass in a disposable database.
- No live Supabase schema, grant, policy, function, data, or production configuration is changed by this work.
- Human review explicitly approves any future production integration, merge, or deployment.

**Current decision:** keep the app's direct sync path and the IndexedDB outbox isolated until the application-level race suite proves safe lifecycle ordering.
