# Teacher Assistant locale contract (foundation)

**Status:** Interface-locale selector integrated; non-English translation content remains pending qualified human review.
**Resource format:** Versioned UTF-8 JSON.
**Supported identifiers:** `en`, `om`, `am`, `ti`.

## Separate language concepts

- `interfaceLocale`: language of SEM controls, navigation, validation and help. It is an explicit user preference.
- `contentLanguage`: language in which a lesson is delivered.
- `sourceLanguage`: language of source material used to prepare the lesson.

Changing an interface locale must not edit lesson content, delivery-language metadata or source-language metadata. Selecting a lesson language does not translate a lesson.

**Current implementation note:** inspection of the Teacher Assistant page at PR #68's base head found a single “Working language” lesson field. It did not find a separate source-language field or explicit `contentLanguage`/`sourceLanguage` properties. The user-facing field is labelled **Content language** and continues to persist in the existing `language` property for backward compatibility. The optional `sourceLanguage` property records source material separately. `contentLanguage` is the conceptual name for the lesson's delivery language, not a new stored property in this prototype; no automatic translation is implied.

## Resolver behavior

- English (`en`) is the default and fallback.
- Only the fixed locale allowlist is accepted; unknown values fall back to English.
- Locale preferences use the separate local key `sem_teacher_locale_v1`.
- Storage read/write failures must not block lesson planning.
- Missing translated keys use the English source string and are reported through the resolver's test/development diagnostics.
- Resource strings are plain text. Consumers must render them with safe text APIs, never as executable HTML.
- Locale identifiers must never be used to construct dynamic file paths or imports.

## Translation status

The English dictionary is the source dictionary. Afaan Oromoo, Amharic and Tigrigna resource files are intentionally empty and marked `pending-human-review`. This is deliberate: no machine-generated or unreviewed educational terminology is represented as approved translation. Qualified human reviewers must review each language before translated strings are added.

## Current scope and limitations

The Teacher Assistant now has a visible, keyboard-accessible interface-language selector. Its preference is stored independently under `sem_teacher_locale_v1`; the existing lesson-language value remains lesson metadata and is labelled **Content language**. The page loads only fixed, checked-in resource paths and renders translated strings with `textContent`. While Afaan Oromoo, Amharic and Tigrigna dictionaries are empty and pending review, the selector preserves the user's preference but the interface visibly remains in English fallback; the document language also remains `en` so assistive technology reads the text accurately.

The page implements an optional `sourceLanguage` field separately from `language` (content/delivery language). Older records and backups without `sourceLanguage` load with an empty / not-specified value. No automatic translation, external translation requests, cloud sync, authentication, Supabase, production data, deployment or publishing are included.

## Acceptance checks

- Unknown locale and storage failure -> English.
- Missing message in a locale -> English source message.
- Allowlisted locale preference is persisted independently.
- Switching the interface preference does not mutate lesson/source metadata or teacher-authored lesson content.
- Source-language metadata saves, reloads, exports and imports independently of content language.
- Legacy records and backups without source-language metadata remain valid and default to not specified.
- Interface preference storage failures do not block lesson-plan storage.
- The browser tab order includes the new interface-language selector and its accessible name.
- Afaan Oromoo, Amharic and Tigrigna Unicode samples survive UTF-8 JSON round-trips.
- Unreviewed dictionaries remain visibly marked pending and empty.
