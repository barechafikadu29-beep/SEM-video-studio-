# Interface-locale catalogue quality gate

Status: technical validation only; no translation catalogue is approved by this change.

## Purpose

The validator checks that a proposed interface catalogue has all required locales and keys, contains non-empty string values, and preserves interpolation placeholders exactly. The default locale set is English (`en`), Afaan Oromoo (`om`), Amharic (`am`) and Tigrigna (`ti`).

## What it checks

- English is present and supplies the canonical key set.
- Every required locale is present.
- Every locale contains exactly the English keys: no missing or unexpected keys.
- Every value is a non-empty string.
- Placeholder names and multiplicity (for example `{count}` or `{errorName}`) match the English source exactly.
- Unsupported locales and malformed inputs are reported.

## What it does not check

- Translation accuracy, fluency, cultural appropriateness, dialect, terminology or reading level.
- Whether privacy, child-safety and teacher-autonomy notices are faithfully translated.
- Whether a human reviewer approved any translation.
- Whether the inventory contains every visible string in the application.

A passing result is a structural/technical gate only. It must never be represented as proof of reviewed translations or full language support.

## Run

```sh
node --test teacher-assistant-mvp/tests/interface-locale-catalogue-validator.test.cjs
```

## Acceptance sequence before a locale is exposed in the UI

1. Freeze the complete source-key inventory, including runtime messages, native alert/confirm copy, placeholders and rendered labels.
2. Obtain qualified human translations for every key in each proposed locale.
3. Have independent fluent reviewers approve terminology, safety/privacy meaning, teacher autonomy, and local readability.
4. Run this validator and browser tests for interpolation, fallback, keyboard use and persistence.
5. Record reviewer sign-off separately from automated test results.

No locale selector, production page, lesson data, storage key, Supabase resource or deployment is changed by this quality gate.

## Browser loading integration gate

The stacked Teacher Assistant browser suite loads the shared locale scripts through the local HTTP server, not by injecting local file contents. It verifies that `.cjs` and `.js` resources are served with a JavaScript MIME type and that the server sends `X-Content-Type-Options: nosniff`. This catches browser delivery/configuration errors that Node-only tests or Playwright's direct file injection would miss.

The parent integration branch now includes this HTTP-boundary test. The catalogue-gate PR must run its full integration workflow against that updated parent before the stacked change is considered fully validated.
