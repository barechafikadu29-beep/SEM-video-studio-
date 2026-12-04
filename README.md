# Smart Education Media (SEM) Studio

SEM Studio is a planned, open and maintainable workspace for teachers and education teams to turn their own teaching materials into reviewed, multilingual learning media for an international audience.

**Status:** early prototype and planning stage. Uploaded archives have been inventoried, but their behavior, security and deployment have not yet been verified. Proposed capabilities are not claims of shipped functionality.

## Product principles

- Teacher-led: support professional judgment and different teaching styles.
- Bring your own materials: allow teachers to upload their own lesson-plan formats, map their fields and correct extraction before generation.
- Multilingual: plan for English, Afaan Oromoo and Amharic, with human language review.
- Human approval: generated lessons and media remain drafts until authorized approval. Publishing is a separate, explicit action.
- Privacy by default: private portraits, children's images, recordings, learner information and school records stay out of the public repository.
- Accessible and practical: mobile-first, low-bandwidth use and free/open-source components where feasible.
- Traceable: preserve source references, versions, edits, approvals and publishing history.

## Planned teacher workflow

1. Create a private teacher or school workspace.
2. Upload a lesson plan, textbook extract or other authorized source.
3. Identify subject, grade, curriculum, language and learning objectives; correct extracted information.
4. Choose an output format such as explanation, worked example, story, visual, narration, quiz or video.
5. Generate a draft and review accuracy, language, accessibility and age suitability.
6. Revise and approve the draft.
7. Export or publish only after explicit authorization.

## Repository map

- docs/MVP_REQUIREMENTS.md — product requirements and acceptance criteria.
- docs/IMPLEMENTATION_ROADMAP.md — staged delivery plan.
- docs/QA_RELEASE_CHECKLIST.md — release verification.
- docs/PRIVACY_AND_SECURITY.md — privacy and security safeguards.
- docs/EXISTING_WORK_RECONCILIATION.md — preserve and verify earlier prototype and Supabase work.
- docs/REFERENCE_ARCHITECTURE.md — proposed modular architecture and data/security boundaries.
- docs/PROTOTYPE_AUDIT.md — static review of the current local lesson planner.
- SEM-Studio-Online.zip — uploaded browser prototype archive; not yet validated.
- SEM-Video-Studio-Starter.zip — uploaded planning/content starter archive; not yet validated.

## Current limitations

The archives still need full extraction and review in a controlled environment. The browser prototype has not been tested across mobile browsers. A working backend, authentication, private storage, AI generation integration, automated test suite and production deployment have not yet been verified.

## Change control

Work on feature branches and use pull requests for review. Update requirements and roadmap when scope changes. Never commit credentials, private source materials, student data or unapproved media.

## Brand assets

Place only approved, authorized assets in the repository. Suggested assets include `sem-logo.png`, `sem-logo.svg` and a `brand-guide.md`. A teacher-presenter portrait belongs in a private working asset store unless the owner explicitly authorizes publication in this repository. Never commit children's images, private voice recordings or school/learner data without explicit authorization.
