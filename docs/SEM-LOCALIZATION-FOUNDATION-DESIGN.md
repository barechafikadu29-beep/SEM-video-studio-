# SEM Localization Foundation — Design and Acceptance Plan

**Status:** Proposed design; no runtime localization code changed  
**Target:** Teacher Workspace MVP first, then shared SEM shell and Media Studio  
**Languages in initial review:** English, Afaan Oromoo, Amharic, Tigrigna  
**Baseline:** `sem-development` at `e4310b2db41618cd30b26133f5f298f1d573da5c`

## 1. Purpose and current truth

SEM must support teachers who work in one or more languages without conflating interface language, lesson language, source-material language, or a translation operation.

The inspected `sem-development` baseline (`teacher-assistant-mvp/index.html`, blob `fce8e71b361356b56e9247abea6be1699f4bc753`) is a browser-local prototype. It has one lesson `Working language` selector with English, Afaan Oromoo, Amharic, Tigrigna and Other / multilingual. This selector is lesson metadata; it does not translate the interface or lesson. The inspected form does **not** currently expose an interface-locale selector or a separate source-material-language field. Therefore, interface locale and source language are design requirements, not existing baseline capabilities. A browser regression on PR #38 head `73627479702bce44cb7df9042015072d1c6fb2b6` verifies that Afaan Oromoo, Amharic and Tigrigna text survives save, reload, reopen and print. This is content-preservation coverage, not interface localization.

This document defines the smallest safe foundation before any interface strings are changed.

## 2. Language concepts — keep separate

Every lesson or content record should distinguish:

- `contentLanguage`: the primary language used to deliver the lesson.
- `sourceLanguage`: the language of the uploaded or referenced source material.
- `interfaceLocale`: the language of SEM controls, navigation, validation and help text; user preference, not inferred from lesson content.
- `sectionLanguages` (future optional map): language metadata for individual sections when a lesson intentionally mixes languages.
- Translation provenance (future): source language, target language, method/provider, timestamp, reviewer and review status. Do not create these fields until a real translation workflow exists.

Do not silently infer one field from another. Changing the interface locale must never rewrite lesson text. Selecting a lesson language must never imply translation. A mixed-language lesson should preserve the original text and can optionally identify language per section.

Use stable BCP 47-style tags where practical: `en`, `om`, `am`, `ti`. Confirm regional/script subtags with qualified language reviewers before adopting them as permanent data contracts. Existing human-readable values must remain readable during any future migration; no destructive conversion.

## 3. Proposed resource architecture

For the current framework-light HTML prototype, begin with small versioned UTF-8 JSON dictionaries, not a new framework or remote translation service:

```text
teacher-assistant-mvp/
  locales/
    en.json
    om.json
    am.json
    ti.json
  localization/
    locale-contract.md
```

The paths above are a proposal, not files currently present.

Contract:
- Keys are stable semantic identifiers (for example `nav.savedPlans`, `lesson.title.label`, `validation.required`), never English sentences used as keys.
- English is the explicit fallback locale.
- Each dictionary declares a locale and resource version.
- Missing keys fall back to English and are reported in development/test output; never render `undefined` or expose raw key identifiers to teachers.
- Interpolation uses named placeholders and escapes inserted user content through the existing safe DOM/text rendering path. Translation strings are text, never executable HTML.
- Avoid concatenating sentence fragments; translators need complete contextual messages.
- Use Intl APIs only where supported by the project's browser baseline; otherwise keep date/number formatting explicit and tested.
- Keep locale dictionaries in the repository and bundle locally. Do not add a runtime third-party translation request or transmit lesson content to a translation provider.
- Do not add automatic translation in this phase.

## 4. Locale selection and persistence

Add an explicit interface-language preference independent of lesson fields. The selector should show each language in its own familiar name (English, Afaan Oromoo, አማርኛ, ትግርኛ) with an accessible label. Do not assume the teacher can read the currently selected interface; provide a clear recovery route to English.

For the prototype, persist only a small preference such as `sem_teacher_locale_v1` in localStorage. Validate it against the allowlisted locale set on every read. Unknown, malformed or unavailable values fall back to English without blocking the app. Do not alter saved lesson records to store this preference.

A future signed-in product may sync locale preferences only after the identity/workspace model is approved. Do not connect this preference to Supabase or any production account data now.

## 5. Script, typography and layout

- Preserve Unicode exactly as entered; do not transliterate, strip combining marks, or normalize stored user content as a side effect of rendering.
- If normalization is needed for search or comparison, derive a separate comparison value (NFC) and retain the original source string.
- Ethiopic script in Amharic and Tigrigna is generally left-to-right. Do not set RTL merely because text is non-Latin.
- Allow per-field `dir="auto"` for user-authored mixed-script text where browser support is reliable; keep the surrounding interface direction explicit.
- Test fallback fonts on Android and desktop Chromium; choose system-friendly fonts before adding external font downloads. Ensure headings, controls, print and narrow screens do not clip glyphs.
- Test punctuation, Ethiopic numerals, Latin numerals, apostrophes, Oromo-specific characters, combining marks and mixed-language paragraphs.
- Avoid fixed widths that assume English label lengths. Buttons and navigation must wrap or grow without overlap.

## 6. Translation governance

Interface strings for Afaan Oromoo, Amharic and Tigrigna must be reviewed by competent human speakers familiar with education terminology. Each resource change should record reviewer/date in the PR description or a maintained review log. Machine-generated draft translations, if ever used, must be labelled as drafts and never treated as approved.

Maintain a terminology list for recurring education terms (objective, success criteria, formative assessment, differentiation, misconception, reflection, learner voice). Permit a school to use an accepted local term without changing the canonical key. Do not claim all curriculum terms are equivalent across languages.

## 7. Privacy and security boundaries

- Locale selection and rendering are local operations.
- Never send lesson text, uploaded files, learner data or school records to a translation API as part of localization.
- Dictionary values are untrusted display text; no `innerHTML` insertion.
- Validate locale identifiers against a fixed allowlist; never use user input to construct a file path or dynamic import.
- No new permissions, authentication, cloud storage, telemetry or production database changes.
- No automatic translation or publication.

## 8. Incremental implementation sequence

1. **Inventory (no behavior change):** enumerate visible strings and classify navigation, form labels, help, validation, status and print-only text.
2. **Contract and English dictionary:** move a small, representative set of strings into stable keys; verify exact English parity before adding other languages.
3. **Locale resolver:** allowlisted locale, English fallback, missing-key diagnostics in tests, safe interpolation.
4. **Preference control:** explicit interface locale selection and resilient local preference; lesson content remains untouched.
5. **Human-reviewed translations:** add one locale at a time, with reviewer evidence and terminology checks.
6. **Accessibility and responsive review:** keyboard selection, screen-reader announcement, focus visibility, label wrapping, print and mobile.
7. **Expand to Media Studio:** reuse the contract only after the teacher workspace implementation is stable; do not duplicate incompatible locale models.

Each increment should be a separate reviewable change. Do not combine this work with cloud sync, authentication, migration or AI translation.

## 9. Acceptance test matrix

| Area | Test | Expected result |
|---|---|---|
| Fallback | Unknown locale preference | App opens in English; no crash |
| Missing key | Remove a test dictionary key | English fallback is rendered; test reports missing key |
| Locale isolation | Change interface locale with a saved lesson | Lesson title, objectives and body remain byte-for-byte unchanged |
| Content isolation | Change lesson language | Interface labels remain unchanged |
| Source isolation | Change source-material language | Delivery language and lesson text remain unchanged |
| Unicode | Save/reload Afaan Oromoo, Amharic, Tigrigna and mixed text | Exact content preserved |
| Rendering safety | User content contains HTML-like text | Displayed as text; no execution or DOM injection |
| Layout | Long labels and narrow viewport | No overlap, clipping or horizontal overflow |
| Accessibility | Keyboard and screen reader operate locale control | Name, selected value and change are perceivable |
| Print | Print after switching locale | Correct labels and all authored content remain readable |
| Resilience | Corrupt preference storage | English fallback; lesson data unaffected |
| Offline | Load with network disabled | Bundled locale resources still work |

## 10. Definition of done and release gates

A locale is not complete merely because a JSON file exists. It is complete only when:
- all visible strings for the scoped workflow are accounted for;
- a qualified reviewer has reviewed the translation and terminology;
- fallback, Unicode, layout, accessibility, print and offline tests pass;
- no user-authored lesson content is modified by locale switching;
- known untranslated or draft strings are disclosed.

Before a production release, perform a separate privacy, accessibility and browser-support review. This design does not authorize production deployment or changes to Supabase, authentication, permissions, or data.

## 11. Explicitly not implemented by this document

No interface translation, translation API, automatic language detection, per-section language editor, locale preference control, cloud preference sync, curriculum mapping or production integration is implemented by this design. These remain planned until code and acceptance tests are delivered.


## 12. Baseline verification blocker (2026-12-08)

The localization design PR is documentation-only; its pull-request checks nevertheless execute the repository's existing template-builder and DOCX parser workflows. On localization PR head `4f4763237e300489a6ba7ef19861cb3a19aecc8a`, template-builder run [47817451469](https://github.com/barechafadu29-beep/SEM-video-studio-/actions/runs/47817451469) failed in the existing `teacher-assistant-mvp/tests/template-parser.test.cjs` suite (10 passed, 2 failed). The failing tests could not locate/extract the JSON parser function and then raised a syntax error while evaluating the extracted source. The run checked out merge commit `af531ced1bae3a13cd989db9938676d2b9fd5a35` (localization commit merged for CI with base `e4310b2db41618cd30b26133f5f298f1d573da5c`). No localization files or runtime code were involved in those failures.

For comparison, the teacher-workspace branch head `eee1dbc5980049abb5b7fc2c577694c5758a7956` has successful exact-head runs for the browser, template-builder and DOCX parser workflows: `47661011886`, `47661011883` and `47661011757`, respectively. That branch is not the base of this design PR, so its passing results do not clear the base-branch failure. Keep this PR Draft until the base workflow regression is independently diagnosed and corrected in its own scoped change, then rerun the localization PR checks.


## 13. Baseline audit correction (2026-12-10)

A direct read-only inspection of `teacher-assistant-mvp/index.html` on `sem-development` at `e4310b2db41618cd30b26133f5f298f1d573da5c` confirms the current form fields and their IDs. The only language control is `#language` (labelled “Working language”); there is no `#interfaceLocale` control and no source-language control. The lesson record is assembled from the explicit `fields` allowlist, which includes `language` but no `sourceLanguage` or `interfaceLocale`. The storage key is `sem_teacher_plans_mvp_v1`. This confirms that the three-language-concept separation is a proposed target contract and is not yet implemented in the inspected baseline.

Implementation implication: do not write browser tests against guessed locale controls or assert a source-language field exists before the UI contract is implemented. First inventory the current form and saved-record shape; then add the explicit source-language and interface-locale controls as separate, independently reviewed changes. The interface preference must remain outside lesson records, while source-language metadata must be added without rewriting existing lesson text or silently deriving it from `language`. Existing records without a source-language value must remain readable and editable. No runtime code, lesson data, storage key, Supabase configuration, deployment or publishing was changed by this audit correction.


## 14. Legacy lesson-language compatibility contract (2026-12-10)

The current browser prototype persists the lesson delivery-language choice under the property `language`. Section 2 uses `contentLanguage` as the proposed clearer domain name. These names must not be treated as interchangeable in the current implementation, and a future rename must not be performed by simply changing the form field or validator allowlist.

Until a separately reviewed, versioned migration is implemented:

- Keep reading and writing the existing `language` property for current records and backups.
- Do not silently add `contentLanguage` alongside `language`; two independently editable values could disagree.
- Do not derive `sourceLanguage` from `language`. A lesson may be delivered in Afaan Oromoo while its source is an English textbook, or use mixed-language sources.
- Do not put `interfaceLocale` in a lesson record. It remains a separate teacher preference.
- A missing source-language value means “not recorded”, not “same as lesson language”.
- Existing saved records and backups must remain readable and exportable without losing their original `language` value.

If the product later adopts `contentLanguage`, do so only through an explicit backup/schema version transition. Specify a deterministic rule for old records, preserve the original value, reject or safely surface conflicting dual values, and make the migration idempotent. Do not change the localStorage key or rewrite all saved records as part of a localization-only UI change.

Additional migration acceptance tests required before any rename:
1. Load a legacy record containing only `language`; it remains editable and exports with the same value.
2. Load a legacy backup with no `sourceLanguage`; it remains “not recorded” and is not assigned from `language`.
3. Changing the interface locale does not change `language`, source metadata or lesson text.
4. If a versioned migration introduces `contentLanguage`, repeated migration produces the same result and preserves the original language value.
5. A record with conflicting `language` and `contentLanguage` is not silently resolved by choosing one; it is rejected or shown for explicit teacher resolution without overwriting the original backup.

This is a design and test contract only. No schema migration, runtime field, storage-key change or record rewrite is authorized by this section.
