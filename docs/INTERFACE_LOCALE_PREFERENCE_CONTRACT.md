# SEM Teacher Assistant — Interface Locale Preference Contract

Status: design contract for review; no runtime behavior is changed by this document.

## Purpose

Define how a teacher may choose the language used by the Teacher Assistant interface without changing the language of a lesson, rewriting a saved plan, or implying that all interface translations are already complete.

## Verified current implementation

Inspected on the `sem-teacher-assistant-playwright-objective-roundtrip` branch at base commit `89ee4f22e29cde29d3e403bd3b8c5f802e3783a6`:

- The single-page application is `teacher-assistant-mvp/index.html`.
- The lesson form has a control with id `language` and the visible label “Working language”. It is serialized into each lesson record as the existing `language` field.
- Lesson plans are stored in browser local storage under `sem_teacher_plans_mvp_v1`.
- The page already has guarded recovery behavior for lesson-plan storage read/write failures. That behavior must not be weakened.
- The locale resolver foundation is developed separately in PR #122 and its malformed-dictionary hardening in PR #125. Neither PR currently adds a selector or persists an interface preference.

## Contract for a future implementation

1. **Separate preference namespace.** Persist the interface preference only under a new key, proposed as `sem_interface_locale_v1`. Do not add `interfaceLocale` to lesson records or change the existing lesson `language` field.
2. **Supported locale identifiers.** Use the resolver's normalized identifiers: `en`, `om`, `am`, and `ti`. Regional tags may be normalized by the resolver; stored values should be canonical identifiers.
3. **Safe fallback.** If the preference is absent, malformed, unsupported, or cannot be read, render the interface in English. A preference-storage failure must not block lesson creation, saving, export, import, or deletion.
4. **Non-destructive writes.** A preference update may write only the preference key. It must never serialize, migrate, or rewrite `sem_teacher_plans_mvp_v1`.
5. **Lesson-language independence.** Changing the interface preference must leave every lesson's `language` value and all other lesson fields byte-for-byte unchanged in storage.
6. **Honest translation coverage.** Do not label a locale as fully supported until the visible interface strings have reviewed translations. Missing individual strings must fall back to English. Preserve Afaan Oromoo, Amharic, and Tigrigna Unicode exactly.
7. **Teacher control.** The preference changes interface wording only. It must not prescribe a teaching method, change lesson content, or trigger AI generation, synchronization, or publication.
8. **Accessibility.** The selector must have a visible, programmatically associated label, keyboard operation, visible focus, and a current-value announcement that works with assistive technology.
9. **No cloud coupling.** This browser-only prototype must not send the preference to Supabase or another service. Any future account-level synchronization requires a separate reviewed design and explicit user-facing behavior.

## Required browser acceptance tests

Use the real page and actual selectors after inspecting the markup; do not invent selectors.

- A first visit with no preference uses English and does not create or alter a lesson record.
- Selecting each supported locale persists across reload.
- An unsupported or malformed stored preference falls back to English without throwing.
- A blocked preference-key read or write falls back safely and leaves lesson planning usable.
- Changing the interface preference leaves the exact raw value of `sem_teacher_plans_mvp_v1` unchanged.
- A saved lesson whose `language` is Afaan Oromoo remains Afaan Oromoo after changing the interface to Amharic or Tigrigna, reloading, editing, and saving.
- Keyboard-only users can reach, change, and verify the preference.
- Unicode strings for Afaan Oromoo, Amharic, and Tigrigna survive render and reload without normalization loss.

## Explicit non-goals

This contract does not implement the selector, translate the full interface, alter lesson records, change storage recovery, add cloud sync, or authorize production deployment. Implementation should be a separate small change with exact-head browser CI and remain a Draft PR until reviewed.
