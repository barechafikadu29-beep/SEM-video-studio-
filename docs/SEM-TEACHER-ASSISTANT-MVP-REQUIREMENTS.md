# SEM Teacher Assistant MVP — Product Requirements

**Version:** 0.1  
**Status:** Prototype scope for development  
**Branch:** `sem-development`

## Purpose
Give teachers a flexible workspace to prepare, organize, review and reflect on lessons. The assistant supports professional judgment; it does not prescribe one pedagogy, replace teachers or claim to generate AI content before an AI service is integrated.

## Core lesson-plan fields
- Plan title, working language, country/curriculum, grade or learner level, subject, topic and duration.
- Learner context without personally identifying learner data.
- Learning objectives and success criteria.
- Prior knowledge and likely misconceptions.
- Resources and preparation.
- Teacher-selected teaching approach or style.
- Lesson sequence and teacher/learner activities.
- Differentiation, inclusion and learner support.
- Formative assessment and feedback.
- Post-lesson reflection.

## MVP interactions
1. Create, edit and save a lesson plan.
2. View saved plans and reopen a plan.
3. Set status: Draft, Ready for review, Reviewed.
4. Delete only after confirmation.
5. Export plans as JSON and merge a JSON backup.
6. Print the current plan using browser print.

## Language
The initial language selector includes English, Afaan Oromoo, Amharic, Tigrigna and Other/multilingual. This first prototype stores the selected language as metadata; it does not automatically translate labels or content. Full interface localization is a later task.

## Data and privacy boundary
This prototype stores plans in browser local storage only. It has no authentication, cloud sync, database persistence, multi-device access or organization sharing. Do not use it with identifiable student information or confidential school records. A later authenticated/cloud version needs tenant-aware authorization, RLS, backup/recovery and a reviewed retention policy before real school use.

## Explicit non-goals
- AI-generated lesson plans, translation or claims of evidence validation.
- Student profiles, grades or identifiable learner records.
- School-wide sharing, collaboration or role-based approvals.
- Database migrations or changes to existing SEM tables.
- Automatic publishing or external integrations.

## Acceptance checks
- Create a plan with required title and objectives.
- Saved plan remains after refresh in the same browser.
- Reopen and edit a saved plan.
- Deletion requires confirmation.
- Export creates valid JSON; import rejects malformed input and merges by ID.
- Print view focuses on the lesson plan.
- Responsive on narrow and desktop viewports.
- UI clearly discloses local-only storage and warns against sensitive learner data.

## Next phase gates
1. Run browser tests on desktop and mobile.
2. Review local storage/import code and accessibility.
3. Design a dedicated lesson-plan schema rather than overloading `sem_content_plans`.
4. Prepare a reviewed SQL migration with per-user ownership and RLS; do not apply until explicitly approved.
5. Add cloud sync, version history and organization roles only after tests.
6. Add optional AI assistance with teacher-controlled prompts, transparent limitations, editability and human review.
