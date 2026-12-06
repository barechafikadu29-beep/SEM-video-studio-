# Teacher Assistant objective-alignment implementation contract

Status: **Prototype implementation in Draft PRs #51 and #53–#56; not production-ready**  
Scope: local-first Teacher Assistant lesson planner; no learner records, cloud persistence or automatic grading.

## 1. Purpose

Make the relationship between intended learning, planned activities and assessment evidence explicit without forcing a single teaching method. A teacher may use one activity for several objectives, several activities for one objective, or intentionally leave an objective unassessed in a particular lesson. The interface should reveal gaps and ask for teacher review; it must not silently invent links or claim that a learner has mastered an objective.

## 2. Minimal data contract

Add an optional `objectiveAlignment` property to a lesson-plan record:

```json
{
  "objectiveAlignment": {
    "version": 1,
    "objectives": [
      { "id": "obj-1", "text": "Compare two fractions" }
    ],
    "activities": [
      { "id": "act-1", "title": "Fraction-strip comparison", "objectiveIds": ["obj-1"] }
    ],
    "assessments": [
      { "id": "assess-1", "title": "Explain which fraction is larger", "objectiveIds": ["obj-1"], "evidenceType": "explanation" }
    ],
    "notAssessed": [
      { "objectiveId": "obj-1", "reason": "This lesson introduces the concept; evidence will be gathered next lesson." }
    ],
    "reviewNotes": "Teacher-authored note"
  }
}
```

Rules:
- IDs are stable, non-empty strings unique within their own collection. Do not treat an ID as authorization.
- Every activity/assessment link must reference an objective in the same plan.
- An activity may link to multiple objectives; an objective may link to multiple activities and assessments.
- Text is teacher-editable and bounded (maximum 500 characters per title/text; maximum 50 objectives, 100 activities and 100 assessments per plan).
- `notAssessed` is optional for compatibility; when present it is an array of at most 50 `{ objectiveId, reason }` records. Each objective ID must exist in the same plan, and each reason is required and limited to 500 characters.
- An objective cannot simultaneously have linked assessment evidence and be marked intentionally not assessed in the same lesson. Correct the conflict rather than silently choosing one state.
- Older v1 objects without `notAssessed` remain valid and normalize to an empty list.
- `version` is required and currently equals 1. Unknown future versions must be rejected with a clear message, not guessed.
- The structure is optional. Existing plans and legacy backups without it remain valid and unchanged.
- Preserve unknown legacy plan fields only where the existing backup contract permits them; do not weaken that contract for this feature.

## 3. Teacher-facing behavior

1. Keep the existing free-text objectives, activities and assessment fields available. The structured alignment panel is an optional companion, not a replacement.
2. Provide an explicit “Add objective”, “Add activity” and “Add assessment evidence” workflow.
3. Offer objective checkboxes for activity and assessment links. Never infer a link from similar wording.
4. Show neutral review prompts:
   - “This objective has no linked activity yet.”
   - “No assessment evidence is linked to this objective.”
   - “This activity is not linked to an objective.”
5. Let teachers mark an objective “intentionally not assessed in this lesson” with a teacher-authored reason. Do not present this as a failure.
6. Editing or deleting an objective must show the affected links and require confirmation before removing or changing them.
7. Keep all suggestions editable and dismissible. Do not score teachers or learners, auto-grade, diagnose, or claim mastery.

## 4. Validation and import contract

Validate the complete alignment object before mutating in-memory plans or localStorage:
- Plain object only; exact supported top-level keys for version 1.
- Collection type and size limits enforced.
- Every row is a plain object with only documented fields.
- IDs are non-empty, bounded and unique within each collection.
- Text, evidence type and intentional non-assessment reasons are bounded strings; required labels/reasons are non-empty.
- Every reference points to an objective ID in the same plan; dangling references reject the entire import.
- Duplicate links are rejected or normalized deterministically before save; preferred behavior is reject with an actionable error.
- Missing `objectiveAlignment` means legacy plan; do not synthesize misleading data.
- A failed import must leave the current plans, UI count and localStorage byte-for-byte unchanged.
- Valid export/import round-trip preserves IDs, link relationships, intentional non-assessment reasons, notes and version.

## 5. Acceptance tests

### Unit tests
1. Accept a valid v1 alignment with one objective, one activity and one assessment.
2. Accept one activity linked to multiple objectives.
3. Accept multiple activities linked to the same objective.
4. Reject unsupported version, arrays where objects are required, null rows and unexpected fields.
5. Reject duplicate/empty/oversized IDs and duplicate links.
6. Reject dangling objective references in both activities and assessments.
7. Enforce per-collection limits and text limits.
8. Accept a legacy plan without the optional property.
9. Preserve a teacher-authored reason for an intentionally unassessed objective without converting it to a mastery result.
10. Reject an intentional-gap record with a missing/oversized reason, unknown/duplicate objective reference, unsupported fields, or a conflict with linked assessment evidence.
11. Accept older v1 alignment objects that omit `notAssessed`.

### Browser tests
1. Add, edit and remove objectives and verify stable link updates.
2. Link one activity to two objectives and verify both are shown after reload.
3. Link an assessment to an objective and verify the relationship survives export/import.
4. Show a missing-activity prompt and allow the teacher to dismiss or resolve it.
5. Confirm deleting an objective displays affected links before mutation.
6. Attempt an import with a dangling reference; verify alert and unchanged localStorage/UI.
7. Import a legacy backup with no alignment property; verify successful import and no fabricated links.
8. Verify Afaan Oromoo and Amharic Unicode text round-trips unchanged.
9. Verify keyboard operation, accessible labels, responsive layout and no page errors.

## 6. Rollout sequence

- **A. Pure validator:** implement a standalone validator with unit tests; no UI change.
- **B. Local persistence:** add optional property to the local planner and round-trip tests.
- **C. Teacher UI:** add optional alignment panel and browser tests.
- **D. Review:** accessibility, multilingual review and teacher pilot; keep Draft until review.
- Do not connect this prototype to Supabase, cloud sync, learner accounts or publication as part of this work.
