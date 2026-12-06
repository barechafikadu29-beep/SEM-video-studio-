# SEM Teacher Workspace — Verified Current-State Audit

**Audit date:** 2026-12-06  
**Audit baseline:** `main` at `03e5093484bc114c405666cb1e3ccd680f1e1fa8`  
**Inspected source:** `teacher-assistant-mvp/index.html`  
**Purpose:** Separate existing behavior from architecture proposals and identify safe next engineering work.

## 1. Evidence inspected

The current repository tree on `main` contains these tracked paths:
- `README.md`
- `SEM-Studio-Online.zip`
- `SEM-Video-Studio-Starter.zip`
- `SEM_SYNC_OUTBOX_RISK_REGISTER.md`
- `teacher-assistant-mvp/index.html`

The teacher planner source is a single-page HTML/CSS/JavaScript prototype (11,075 characters, 41 lines; minified/condensed formatting). The README at repository root is for SEM brand assets, not a full product overview. The archive files were not unpacked or inspected during this audit, so this report does not claim they contain no additional application modules.

## 2. Verified feature inventory

| Capability | Evidence in inspected planner | Status |
|---|---|---|
| Create lesson plan | Form with required title and objectives | Implemented in local prototype |
| Edit lesson plan | `editPlan` loads selected record into form | Implemented in local prototype |
| Delete lesson plan | `deletePlan` removes record after confirmation | Implemented in local prototype |
| Save plans | Browser `localStorage` key `sem_teacher_plans_mvp_v1` | Implemented locally only |
| Backup export | JSON Blob download | Implemented locally |
| Backup import | JSON parse and merge confirmation | Implemented locally; validation is limited |
| Language selection | English, Afaan Oromoo, Amharic, Tigrigna, other/multilingual | Input choice only; interface is not translated |
| Curriculum and class context | Free-text curriculum, grade, subject, topic | Manual fields; no school assignment integration |
| Teaching approach | Teacher-editable free-text field | Implemented as a planning field |
| Differentiation | Free-text inclusion/support field | Implemented as a planning field |
| Formative assessment | Free-text assessment/feedback field | Implemented as a planning field |
| Reflection | Post-lesson reflection field | Implemented as a planning field |
| AI generation | No generation client or orchestration in inspected source | Absent in inspected planner |
| Cloud sync | Prototype notice says no cloud sync; storage is browser-local | Absent in inspected planner |
| Authentication / school membership | No auth or tenant membership in inspected source | Absent in inspected planner |
| Role/assignment authorization | No role or assignment checks in inspected source | Absent in inspected planner |
| Resource upload/library | No upload or resource library in inspected source | Absent in inspected planner |
| Assessment item bank / results | No structured assessment engine in inspected source | Absent in inspected planner |
| Communication / parent portal | No messaging workflow in inspected source | Absent in inspected planner |
| Audit trail / approval workflow | Status choices exist, but no reviewer identity or approval record | Absent beyond local status label |
| Offline synchronization | No outbox integration in inspected planner | Absent in inspected planner |

**Important scope limitation:** “Absent” means absent from this inspected HTML file, not necessarily absent from the zipped application packages or every branch. Those artifacts require separate inspection before a repository-wide claim is made.

## 3. Current local data shape

The planner stores an array of plan objects under `sem_teacher_plans_mvp_v1`. The fields are:

```text
id, updatedAt,
title, language, curriculum, grade, subject, topic, duration, status,
context, objectives, prior, materials, approach, activities,
differentiate, assessment, reflection
```

The generated ID is a timestamp/random string. Records are serialized as JSON in browser localStorage. There is no explicit schema version, tenant ID, owner ID, assignment ID, revision history, deletion tombstone or server synchronization contract in this inspected source.

## 4. Security and reliability observations

### 4.1 Imported record ID is interpolated into inline JavaScript

The plan list currently creates an inline handler using the record's `id` value inside a single-quoted JavaScript string. The import routine accepts arbitrary object properties and does not validate the ID type/format before saving. A crafted imported backup could therefore place hostile syntax into the generated event-handler attribute.

**Priority:** high for a local prototype that supports importing untrusted JSON.  
**Recommended fix:** remove inline JavaScript handlers from generated markup. Use event delegation and `data-action` / escaped `data-id` attributes, or create DOM nodes and attach listeners. Validate imported records against an explicit allowlist schema and reject duplicate/invalid IDs. Add a regression test using an ID containing quotes and markup-like characters.

### 4.2 Import validation is too permissive

The importer checks only that the top-level value is an array and each member is a non-array object. It then merges arbitrary properties and values into application state. It does not cap file size, record count, string lengths, or validate known fields.

**Recommended fix:** define a versioned backup schema, cap input size/count/field lengths, validate each record, and present a clear per-record rejection summary. Do not silently coerce malformed values into usable plans.

### 4.3 Local-only storage is not a backup guarantee

The UI correctly warns that plans remain in this browser and may be lost when browser data is cleared. Exported backups are user-controlled files and are not encrypted by the prototype.

**Recommended fix:** keep the warning visible; do not store confidential student information; add explicit backup guidance and schema version. Do not imply cloud durability.

### 4.4 Status labels are not approvals

The form allows the author to choose “Reviewed” without a separate reviewer identity, timestamp, scope or audit event.

**Recommended fix:** rename or constrain this status in the local prototype, or implement a genuine approval object only after authenticated roles and server-side authorization exist.

### 4.5 Missing server-side identity and tenant controls

The inspected page has no authenticated identity or school assignment context. It must not be used as a multi-user school system or store real learner records until a server-backed authorization layer and privacy controls exist.

## 5. Safe next implementation slice

The first code change should be a contained hardening pass on the local planner, before adding AI or cloud features:

1. Replace inline handlers in dynamic plan rows with delegated event listeners.
2. Validate imported JSON against an explicit, versioned schema.
3. Add limits for file size, number of records, field length and ID format.
4. Reject or quarantine malformed records without corrupting existing plans.
5. Add regression tests for hostile IDs, invalid fields, duplicate IDs, oversized imports and normal round-trip import/export.
6. Keep storage local-only and retain the existing privacy warning.
7. Update UI copy so “Reviewed” cannot be mistaken for an authenticated school approval.

After that hardening, implement the smallest teacher-workspace workflow: dashboard summary, explicit teacher-selected class context (still local/demo data until identity integration), lesson plan draft, assistant-draft placeholder behind a provider-neutral interface, human review, and export.

## 6. Explicit non-actions

This audit and the subsequent archive review did not:
- inspect or change production databases, authentication, RLS, secrets or permissions;
- connect the planner to the IndexedDB outbox prototype;
- add real student data or access browser storage;
- deploy, publish or merge any pull request.

The two root ZIP archives were inspected in memory without modifying them:
- `SEM-Studio-Online.zip`: README and a single-page Supabase-connected prototype. A separate static security review records critical cross-account localStorage adoption and destructive backup-import risks, plus unverified RLS, incomplete deletion reconciliation, dropped concurrent sync requests and non-authoritative approval status.
- `SEM-Video-Studio-Starter.zip`: README, brand-asset guidance, open-source workflow, architecture, production checklist and approved English Episode 001 script. No generated video, portrait assets or reviewed translations are included.

See `SEM_CLOUD_PROTOTYPE_SECURITY_REVIEW.md` for the detailed static findings and remediation sequence.

## 7. Next audit targets

- Keep the cloud prototype isolated until account-boundary and backup-recovery issues are fixed and Supabase RLS is independently verified.
- Build synthetic cross-account tests and transactional/rollback backup-import tests.
- Inspect the full application branch/PR file tree and map duplicate or competing entry points.
- Compare the planner source on `main` with the current development branch before any code update.
- Add browser-level regression coverage for the planner rendering and import/export round trip.
