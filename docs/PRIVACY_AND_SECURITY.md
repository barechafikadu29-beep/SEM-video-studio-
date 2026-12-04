# SEM Studio — Privacy and Security Baseline

SEM may process lesson plans, school documents, teacher portraits, voice recordings and information about children. Treat these as private by default.

## Repository rules
- Never commit passwords, API keys, access tokens, private keys or production environment files.
- Do not commit student names, grades, contact details, medical information, school records, private portraits, children's images or voice recordings.
- Use synthetic or explicitly authorized, anonymized fixtures.
- Store user uploads privately; a public Git repository is not an upload store.

## Application rules
- Require authentication for private workspaces.
- Enforce authorization on the server for every file and record request; hiding a button is not access control.
- Use least-privilege roles and separate school workspaces.
- Validate file extension, MIME type, actual file signature and size.
- Store uploads outside executable/public web roots and use authorized, short-lived download links where supported.
- Avoid putting sensitive source text in analytics, logs, URLs or error reports.
- Encrypt traffic in transit and use provider-supported encryption at rest.
- Document retention and deletion.
- Obtain permission before using a person's portrait, voice or student-related material in generated media.
- Tell users which external AI provider will receive their material and how it is handled before sending it.

## AI and publishing controls
- Mark generated content as draft and preserve source references.
- Make uncertainty visible and require human review for educational accuracy and language quality.
- Require explicit confirmation before publishing to a public channel.
- Keep an audit trail of who approved and published each item.

## Incident response
Document how to revoke credentials, disable integrations, remove exposed media, notify affected workspace owners and restore a clean backup. Rotate credentials suspected of exposure.
