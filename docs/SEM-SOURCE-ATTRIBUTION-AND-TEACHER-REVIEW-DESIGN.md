# SEM Source Attribution and Teacher Review — Design Proposal

**Status:** Design proposal only; not implemented in the local material workspace.  
**Scope:** Local-first teacher workflow. No cloud sync, AI calls, document uploads, media rendering, or publishing.

## 1. Goals

- Help teachers record where source material came from and the basis on which they may use it.
- Keep the original source passage unchanged and distinguish it from teacher-authored lesson outputs.
- Make review stages visible without implying that a package is curriculum-approved, legally cleared, or ready to publish.
- Preserve existing version-1 backups and locally saved packages.

## 2. Proposed source-attribution record

Add an optional `sourceAttribution` object to a package. Every field is optional so teachers can use the workspace for their own notes without inventing citation details.

| Field | Purpose | Suggested limit |
|---|---|---:|
| `creatorOrAuthor` | Author, institution, or organization as printed on the source | 200 chars |
| `sourceTitle` | Full title, if different from the teacher's short workspace title | 300 chars |
| `publisher` | Publisher or issuing institution | 200 chars |
| `referenceUrl` | Direct reference URL; store as text and never auto-fetch | 2,000 chars |
| `publicationDate` | Date printed on source, if known | ISO date or blank |
| `accessedDate` | Date the teacher consulted the source | ISO date or blank |
| `locationInSource` | Page, chapter, section, or paragraph reference | 160 chars |
| `licenseOrPermission` | License name, permission note, or teacher's own-material declaration | 500 chars |
| `attributionNotes` | Additional citation/context notes | 1,000 chars |

Do not infer a license from a URL or source type. A teacher's permission checkbox is a reminder, not legal verification. Do not collect student names, personal contact details, or other unnecessary personal data.

## 3. Proposed review lifecycle

Use a small explicit state machine:

1. **Draft** — editable teacher work; default for all newly created and migrated packages.
2. **Ready for review** — teacher indicates that the package is ready for another review.
3. **In review** — a reviewer has begun checking it.
4. **Changes requested** — reviewer has identified revisions; package returns to teacher editing.
5. **Reviewed** — a named/role-described reviewer has completed the review.

A reviewed state is not a claim of legal clearance, curriculum endorsement, accessibility certification, or publication approval. Publishing remains outside this prototype and must require a separate, explicit human approval workflow.

Suggested optional review metadata:
- `reviewedAt`: ISO timestamp, only when review is completed.
- `reviewerRole`: role or team label; avoid requiring a person's full name.
- `reviewNotes`: concise feedback, with a 2,000-character limit.
- `reviewStatus`: one of the lifecycle values above.

Every transition should be initiated by a user action and explained in the interface. Changing lesson content after review must return the package to **Draft** and clear stale review completion metadata. Do not create a hidden audit trail or claim identity verification.

## 4. Backup compatibility and migration

Do not silently change the current version-1 schema or reinterpret its fields.

Recommended import/export behavior for a future implementation:

- Keep the existing `sem-material-packages` format identifier.
- Export new backups as version **2** only after the version-2 implementation and tests are complete.
- Continue accepting version-1 backups. Migrate each imported package in memory by adding an empty attribution object and a Draft review record; preserve all existing source/output values and IDs.
- Accept version-2 backups only when their exact supported keys, field types, lengths, dates, and enum values validate.
- Never mutate an existing package merely because it was opened. Persist migration only after an explicit save or successful restore.
- Keep the 2 MB file limit and 1,000-package limit unless a separately tested change is approved.
- Add tests proving v1 import → v2 export → v2 import preserves original source text, teacher outputs, package IDs, and language metadata.
- Reject unknown future versions with a clear message; do not guess how to migrate them.

## 5. User experience and accessibility

- Keep attribution fields optional and collapsed under “Source details” by default.
- Clearly distinguish **source language**, **lesson language**, and the language of individual authored sections.
- Show review status as plain text with a timestamp where applicable.
- Provide a visible “Return to Draft” action when content changes after review.
- Ensure keyboard operation, labelled inputs, focus visibility, live status announcements, and readable mobile layouts.
- Explain that data remains in the current browser and that exported backups contain source material.

## 6. Acceptance tests before implementation

1. A version-1 backup imports without data loss and becomes a Draft package with empty optional attribution.
2. Existing version-1 source and output values remain byte-for-byte unchanged through migration.
3. A version-2 backup round-trips all attribution and review fields.
4. Unknown review states, malformed dates, overlong fields, duplicate IDs, and unsupported versions are rejected before replacement confirmation.
5. Cancelled imports and simulated storage failures preserve the previous package list.
6. Editing a Reviewed package returns it to Draft and clears stale review completion metadata.
7. Review state alone never enables publishing, cloud upload, or external AI calls.
8. The interface makes no claim that permission, copyright, curriculum alignment, or reviewer identity has been independently verified.

## 7. Implementation sequence

1. Finalize schema and migration helpers in isolated tests.
2. Add version-1 migration and version-2 validation without changing the current UI.
3. Add optional source-attribution fields and round-trip tests.
4. Add review transitions and edit-invalidates-review behavior.
5. Run the full browser regression suite and inspect accessibility behavior.
6. Keep the work in a Draft PR; do not merge or deploy without explicit authorization.

## 8. Non-goals

This proposal does not implement automatic citation lookup, license verification, AI-generated summaries, translation, document parsing, shared reviewer accounts, cloud storage, media generation, or publication. Those require separate privacy, security, copyright, and human-approval designs.
