# SEM Teacher Assistant MVP — Source Review

**Reviewed source:** `teacher-assistant-mvp/index.html` on `main`, blob SHA `0535b9a04eef4edabba06bff4e671983478f4cb1`.

**Review type:** static source inspection. The app has not been executed in a browser as part of this review. Findings below describe code and visible UI, not successful runtime tests.

## What the prototype currently provides

- One standalone HTML page with embedded CSS and JavaScript.
- Responsive two-column lesson-planning layout that collapses to one column below 800px.
- Lesson fields: title, working language, curriculum, grade, subject, topic, duration, status, learner context, objectives, prior knowledge/misconceptions, materials, chosen teaching approach, lesson activities, differentiation, formative assessment and reflection.
- Local create, edit, delete and print actions.
- JSON export and JSON import.
- Four language labels in a selector: English, Afaan Oromoo, Amharic and Tigrigna.
- A visible warning that the prototype stores plans only in the current browser and does not sync to cloud, generate AI or publish.

## What it does not currently provide

- No login, account, teacher profile or school workspace.
- No cloud database sync or multi-device access.
- No upload of a teacher's lesson-plan template, textbook or source document; JSON backup import is not a lesson-plan document upload workflow.
- No dynamic template mapping or extraction from PDF/DOCX/PPTX.
- No actual multilingual interface or translation workflow; the language selector stores a working-language label.
- No enforced reviewer role, review queue or approval authorization. The status field is a simple editable value.
- No AI generation, narration, voice, image/video generation, media rendering or social publishing.
- No server-side authorization, private object storage, audit trail or backup service.

## Data persistence and import behavior

- Plans are stored in browser `localStorage` under `sem_teacher_plans_mvp_v1`.
- Export downloads the current local plan array as JSON.
- Import validates that the top-level value is an array of objects, then merges by stringified ID.
- If an imported record has an ID already present locally, the imported record replaces that entry in the in-memory map. The user receives a generic merge confirmation, not a collision-by-collision preview.
- Clearing browser storage can remove local plans; local export is the only backup mechanism visible in this file.

Use only synthetic, non-sensitive sample data in this prototype. Do not rely on it as a durable or shared record system.

## Security finding and proposed correction

The current-main renderer places imported `p.id` values into inline JavaScript event handlers. The import path accepts arbitrary object properties, so a crafted ID can escape the JavaScript string context and inject script when the list is rendered. The HTML escape helper is not a substitute for JavaScript-string encoding in an inline event handler.

A targeted correction was submitted in draft PR #4: use escaped `data-id` attributes and delegated event handling instead of interpolating untrusted IDs into inline JavaScript. It is not merged and has not yet passed browser regression tests.

Until that correction is reviewed, avoid importing backups from untrusted sources into the current-main version. Test ordinary and adversarial IDs in an isolated browser profile before deployment.

## Recommended next steps

1. Review and merge the targeted renderer correction only after browser regression tests.
2. Add safe import collision handling and user-visible import summary (new records, updated records, rejected records).
3. Add an explicit backup/restore test and recovery guidance.
4. Decide whether to extend this planner or connect it to the earlier Supabase prototype after reconciling both codebases and data stores.
5. Implement teacher-owned template upload and mapping as a distinct feature; do not mislabel JSON backup import as template upload.
6. Add authentication, server-side authorization and private storage before accepting real school or learner data.
