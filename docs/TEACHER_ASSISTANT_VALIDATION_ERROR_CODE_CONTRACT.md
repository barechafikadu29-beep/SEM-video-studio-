# Teacher Assistant validation error-code contract

Status: runtime implementation is in stacked Draft PR #140; not merged and not translation-approved.

## Purpose

The Teacher Assistant validators need stable, locale-neutral diagnostics without making English wording part of program logic. Existing callers must continue receiving the same TypeError name and exact English message. A future presentation layer can use the stable code and parameters to resolve reviewed teacher-facing messages.

## Runtime contract implemented in PR #140

A validator failure remains a `TypeError` and retains its existing `message` exactly. It additionally exposes:

- `error.code`: a stable uppercase `SEM_...` identifier.
- `error.params`: a JSON-safe object containing only generated field paths, expected types, numeric limits, and static categories.
- `error.name`: remains `TypeError`.

Codes are assigned explicitly at the validation failure sites. The implementation does not parse or classify English messages. The shared helper is used in Node and the browser. The error code and parameters are non-writable, and nested parameter values are deeply frozen.

## Implemented code reference

| Code | Meaning | Parameter shape |
|---|---|---|
| `SEM_VALIDATION_REQUIRED_FIELD` | Required value is missing or blank | `{ path }` |
| `SEM_VALIDATION_INVALID_TYPE` | Value has the wrong type | `{ path, expected }` |
| `SEM_VALIDATION_TEXT_LIMIT` | Text exceeds its limit | `{ path, limit }` |
| `SEM_VALIDATION_COLLECTION_LIMIT` | Collection exceeds its limit | `{ path, limit }` |
| `SEM_VALIDATION_UNSUPPORTED_FIELD` | Object contains a field outside its schema | `{ path }` |
| `SEM_VALIDATION_UNSUPPORTED_VERSION` | Schema version is unsupported | `{ path }` |
| `SEM_VALIDATION_UNKNOWN_OBJECTIVE_REFERENCE` | A link refers to an objective that is not present | `{ path }` |
| `SEM_VALIDATION_DUPLICATE_REFERENCE` | Duplicate ID or objective reference | `{ path, kind }` |
| `SEM_VALIDATION_CONFLICTING_EVIDENCE` | An objective is both assessed and marked not assessed | `{ path }` |
| `SEM_VALIDATION_MINIMUM_ITEMS` | Required minimum number of variants is not met | `{ path, min }` |
| `SEM_VALIDATION_INVALID_INPUT` | Defensive fallback for an unclassified future failure | `{}` |

The parameter shapes intentionally omit objective IDs, arbitrary imported field names, lesson text, teacher notes, learner names, and student work. The English `message` may still contain contextual legacy details for compatibility; the structured `params` must not.

## Import and form integration

1. Objective-alignment and differentiation validators assign codes directly at each failure site.
2. Backup import validates the full incoming payload before writing. A validation failure must leave `sem_teacher_plans_mvp_v1` unchanged.
3. Import wrappers retain the underlying `code` and `params` while preserving the existing contextual English message.
4. Form-level parsing errors outside these two validators remain a separate follow-up; they must not be presented as covered by PR #140.
5. The interface locale remains separate from the lesson's `#language` value. No lesson record or storage-key change is permitted for locale work.

## Tests and validation

PR #140 includes tests for:
- Exact legacy TypeError name and message compatibility.
- Explicit codes and safe parameter shapes from actual objective-alignment and differentiation failure sites.
- Unicode preservation in helper metadata.
- Deep immutability of parameters and non-writable error codes.
- Import-wrapper preservation of codes and parameters in Chromium.
- Invalid-import storage preservation and existing Teacher Assistant regressions.

The latest exact-head workflow results must be checked in GitHub before treating this implementation as verified. A passing automated suite does not replace human review of code names, accessibility, or future translations.

## Localization and child-safety boundary

The code layer is not a translation catalogue. Do not expose a visible interface-locale selector or ship unreviewed Afaan Oromoo, Amharic, or Tigrigna translations. A future resolver must use reviewed catalogue keys, provide an English fallback, preserve Unicode, and avoid interpolating student or teacher-authored content into telemetry or logs.

No learner identity or student work is accepted as a validation parameter. Teacher autonomy remains intact: these diagnostics explain data validation and do not prescribe teaching decisions.

## Review boundary

PR #140 is a Draft implementation proposal stacked on Draft PR #139. Both remain open and unmerged. The code is not adopted into the production application until the dependency chain is reviewed and intentionally integrated. No production data, Supabase, deployment, publishing, or paid infrastructure changes are included.
