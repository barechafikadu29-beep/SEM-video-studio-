# Teacher Assistant validation error-code contract

Status: design proposal only; not runtime-integrated and not translation-approved.

## Purpose

The Teacher Assistant currently exposes validation failures as English `TypeError.message` strings. Message text is not a safe localization or accessibility contract: wording changes can break tests, and translated sentences must never be used as program logic.

Introduce stable, locale-neutral error codes and named parameters while preserving every existing English `message` value for backward compatibility. A later presentation layer can resolve a code through a reviewed interface catalogue and render a teacher-friendly message. Validators remain responsible for data integrity, not translation.

## Compatibility contract

A validation failure should remain a `TypeError` and retain the current `message` exactly. Add:

- `error.code`: stable uppercase identifier, independent of locale and wording.
- `error.params`: a plain JSON-safe object containing only values needed to render the message (for example `{ field: "title", max: 500 }`).
- `error.name`: remains `TypeError`.

Do not put learner names, student work, lesson text, or other user-authored content into `params`. Prefer field names, zero-based row indexes, limits, and opaque IDs only where necessary. Do not parse the existing English message to infer a code; assign the code at the validation failure site.

The browser may continue displaying `message` until a separately reviewed message resolver is integrated. Existing callers that catch an error and read `message` must continue to work. Import wrappers must preserve the original `code` and `params` when adding lesson-plan context; they may retain their current contextual English message.

## Objective-alignment validator: proposed code map

| Current validation condition | Stable code | Suggested parameters |
|---|---|---|
| Root is not a plain object | `SEM_OBJECTIVE_ALIGNMENT_INVALID_OBJECT` | `{ path: "objectiveAlignment" }` |
| Unsupported root/row field | `SEM_VALIDATION_UNSUPPORTED_FIELD` | `{ path, field }` |
| Unsupported schema version | `SEM_OBJECTIVE_ALIGNMENT_UNSUPPORTED_VERSION` | `{ version }` |
| Required collection is not an array | `SEM_VALIDATION_EXPECTED_ARRAY` | `{ path }` |
| Collection exceeds limit | `SEM_VALIDATION_COLLECTION_LIMIT` | `{ path, limit, actual }` |
| Row is not a plain object | `SEM_VALIDATION_INVALID_ROW` | `{ path }` |
| Required ID missing/invalid | `SEM_VALIDATION_REQUIRED_ID` | `{ path }` |
| Duplicate objective/activity/assessment ID | `SEM_VALIDATION_DUPLICATE_ID` | `{ path, id }` |
| Required text missing/blank | `SEM_VALIDATION_REQUIRED_TEXT` | `{ path }` |
| Text is not a string | `SEM_VALIDATION_EXPECTED_TEXT` | `{ path }` |
| Text exceeds maximum | `SEM_VALIDATION_TEXT_LIMIT` | `{ path, limit, actual }` |
| Objective link collection is not an array | `SEM_VALIDATION_EXPECTED_ARRAY` | `{ path }` |
| Linked objective does not exist | `SEM_VALIDATION_UNKNOWN_OBJECTIVE` | `{ path, objectiveId }` |
| Same objective linked more than once | `SEM_VALIDATION_DUPLICATE_OBJECTIVE_LINK` | `{ path, objectiveId }` |
| Not-assessed entry conflicts with assessment evidence | `SEM_OBJECTIVE_ALIGNMENT_CONFLICTING_EVIDENCE` | `{ path, objectiveId }` |
| Duplicate not-assessed objective | `SEM_OBJECTIVE_ALIGNMENT_DUPLICATE_NOT_ASSESSED` | `{ path, objectiveId }` |

## Differentiation validator: proposed code map

| Current validation condition | Stable code | Suggested parameters |
|---|---|---|
| Root is not a plain object | `SEM_DIFFERENTIATION_INVALID_OBJECT` | `{ path: "differentiation" }` |
| Unsupported root/variant field | `SEM_VALIDATION_UNSUPPORTED_FIELD` | `{ path, field }` |
| Unsupported schema version | `SEM_DIFFERENTIATION_UNSUPPORTED_VERSION` | `{ version }` |
| Variants missing, empty, or not an array | `SEM_DIFFERENTIATION_VARIANTS_REQUIRED` | `{}` |
| Variant count exceeds limit | `SEM_VALIDATION_COLLECTION_LIMIT` | `{ path: "variants", limit, actual }` |
| Variant row is not a plain object | `SEM_VALIDATION_INVALID_ROW` | `{ path }` |
| Required variant ID missing/invalid | `SEM_VALIDATION_REQUIRED_ID` | `{ path }` |
| Duplicate variant ID | `SEM_VALIDATION_DUPLICATE_ID` | `{ path, id }` |
| Required label/activity missing | `SEM_VALIDATION_REQUIRED_TEXT` | `{ path }` |
| Text is not a string | `SEM_VALIDATION_EXPECTED_TEXT` | `{ path }` |
| Text exceeds maximum | `SEM_VALIDATION_TEXT_LIMIT` | `{ path, limit, actual }` |
| Objective link collection is not an array | `SEM_VALIDATION_EXPECTED_ARRAY` | `{ path }` |
| Objective link count exceeds limit | `SEM_VALIDATION_COLLECTION_LIMIT` | `{ path, limit, actual }` |
| Linked objective does not exist | `SEM_VALIDATION_UNKNOWN_OBJECTIVE` | `{ path, objectiveId }` |
| Duplicate objective link | `SEM_VALIDATION_DUPLICATE_OBJECTIVE_LINK` | `{ path, objectiveId }` |

## Import and form integration requirements

1. The validators assign codes at the exact failure site; no message-regex classification.
2. The backup importer keeps its validate-all-before-write behavior. A failure on any row must leave the existing `sem_teacher_plans_mvp_v1` value byte-for-byte unchanged.
3. When the importer adds context such as the lesson-plan index, it must retain the original `code` and `params` (and may add a separate `context` object such as `{ planIndex: 2 }`).
4. Form-level objective-reference errors should use the same stable code family, but the form may add a line number parameter.
5. The interface locale preference remains separate from the lesson's `#language` value. Do not change lesson records or the `sem_teacher_plans_mvp_v1` storage key.
6. Do not add an interface-language selector or ship unreviewed Afaan Oromoo, Amharic, or Tigrigna strings as translations.

## Required tests before runtime adoption

- Every current validator failure has a stable code and JSON-safe parameters.
- Existing `TypeError` class and exact English `message` remain unchanged.
- Codes are unique and stable across wording edits.
- Parameters contain no lesson body, student data, or other user-authored text.
- Unicode objective text, reasons, teacher notes, and labels survive validation unchanged.
- Import wrappers preserve the underlying code/parameters.
- Invalid imports preserve existing local storage exactly; include failures from both validators.
- Existing objective-link reload/re-save and backup round-trip browser regressions continue to pass.
- Add a catalogue-key coverage check only after the code set is implemented and reviewed.

## Review boundary

This document is a source-grounded design proposal, not evidence that the validators already emit codes. It does not change runtime behavior, validation rules, lesson schema, browser storage, translations, deployment, Supabase, or publishing. Human review is required before adopting the proposed code names or exposing localized messages to teachers.

Runtime integration is proposed in stacked Draft PR #140. It preserves the legacy English messages and carries locale-neutral diagnostic metadata; exact-head CI and human review are required before adoption.
