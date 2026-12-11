# Teacher Assistant validation-message resolver

Status: isolated implementation in Draft PR #141, stacked on Draft PR #140. No catalogue is approved for teacher-facing localization, and this module is not wired into the visible planner UI.

## Purpose

Convert locale-neutral validation codes into concise, teacher-friendly text without parsing legacy English messages or exposing internal field paths and private identifiers. This is a presentation layer only; validators remain responsible for data integrity.

## Contract

- resolveValidationMessage(error, { locale, catalogues }) returns plain text.
- English is the built-in fallback for unknown locales, missing entries, malformed templates, and unknown codes.
- Only the exact placeholders declared for a code may be used.
- Only bounded integer limits/minimums and a small fixed set of diagnostic categories can be interpolated.
- Raw error.message, field paths, objective IDs, learner data, lesson text, teacher notes, and arbitrary parameters are never rendered.
- Unknown codes resolve to a generic safe message.
- A consuming UI must use a text sink such as textContent, never innerHTML.
- The browser build exposes globalThis.SemValidationMessages; Node tests use CommonJS.

## Localization boundary

The resolver can consume a catalogue supplied by a future integration, but this PR contains no Afaan Oromoo, Amharic, or Tigrigna production catalogue and does not approve any translation. Unicode behavior is tested with synthetic catalogue fixtures only. Do not expose an interface-language selector until translations are human-reviewed for meaning, fluency, cultural context, and reading level.

## Integration intentionally deferred

The current planner displays legacy error.message in existing form and import flows. This PR does not change those visible messages or their accessibility behavior. A later integration must first inventory every validation surface, decide how lesson-plan import context is communicated without leaking private data, use text-only DOM insertion, and add browser tests for focus and screen-reader announcements.

## Validation

Run node --test teacher-assistant-mvp/tests/validation-message-resolver.test.cjs

Tests cover every implemented code family, unknown-code fallback, missing/unsupported locale fallback, strict interpolation contracts, hostile values, privacy boundaries, and Unicode preservation.

## Safeguards

No lesson schema or sem_teacher_plans_mvp_v1 storage-key changes. No visible locale selector, production data, Supabase, deployment, publishing, or paid infrastructure changes. Keep the dependency chain Draft/open/unmerged; never merge PR #30.
