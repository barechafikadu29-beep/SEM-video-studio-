# SEM Studio backup import validation

## Scope

The cloud-prototype workspace backup is the JSON serialization of the local workspace object. The current envelope contains exactly three collections: `episodes`, `plans`, and `media`. This validator is limited to that format; it is not a general cloud restore or account-transfer mechanism.

## Import contract

1. Reject files larger than 25 MiB before parsing.
2. Validate the complete envelope and all three collections before showing the merge confirmation.
3. Require plain JSON record objects and a non-empty string `title` for each record.
4. Bound collection sizes, known string fields, top-level record fields (100 per record), nested extension values (100 keys per nested object), object depth, and field counts.
5. Reject empty record IDs and duplicate IDs within each collection.
6. Accept records without IDs for older local backups; assign a fresh local ID only after confirmation.
7. Preserve bounded JSON-safe extension fields. Reject prototype-sensitive field names (`__proto__`, `prototype`, and `constructor`).
8. Build detached copies before changing live data. Validation failure must leave memory and localStorage unchanged.
9. Require explicit confirmation before merging. Existing records with the same collection-local ID are merged by ID; otherwise records are appended.
10. The normal save path writes localStorage before cloud synchronization. A cloud-sync error must not erase the local import.

## Current record fields

- Episodes: `id`, `title`, `category`, `language`, `format`, `body`, `status`, `created`.
- Plans: `id`, `title`, `date`, `platform`, `language`; cloud-loaded plans may also have `status` and `notes`.
- Media: `id`, `title`, `url`, `language`, `type`; cloud-loaded media may also have `notes`.

Known string fields have field-specific limits. Unknown extension values are recursively cloned and bounded to preserve compatible metadata without accepting prototype-sensitive keys or unbounded nested values.

## Tests

- Node tests cover envelope shape, detached copies, safe extension preservation, malformed collections, required titles, invalid field types, size limits, empty/duplicate IDs, and legacy records without IDs.
- Chromium browser tests cover rejected backups leaving memory and localStorage unchanged, duplicate-ID rejection, legacy import with generated IDs, and local-copy preservation when cloud sync fails.
- The existing malicious-ID browser test serves the validator script as JavaScript rather than incorrectly returning HTML for every request.

## Explicit limitations

- This validates the current browser workspace backup format, not the separate IndexedDB outbox backup format.
- It does not authenticate the backup creator, prove account ownership, encrypt the file, or provide cryptographic integrity.
- It does not delete cloud records or automatically resolve remote conflicts.
- Local-first writes do not protect against browser storage eviction, device loss, or user-cleared site data.
- This prototype is not approved for production integration or deployment.
