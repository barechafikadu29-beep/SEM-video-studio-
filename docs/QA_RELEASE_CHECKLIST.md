# SEM Studio — QA and Release Checklist

A checked box requires recorded evidence.

## Source and build
- [ ] Clean checkout builds with documented commands.
- [ ] Dependencies and versions are recorded.
- [ ] No credentials, private media or learner data are committed.
- [ ] Build and test results are attached to the pull request or release.

## Core workflow
- [ ] User can sign in and sign out.
- [ ] Workspace roles and permissions are tested.
- [ ] Teacher can upload a sample lesson plan and correct its extracted structure.
- [ ] Original source remains unchanged.
- [ ] Generated draft retains source and version references.
- [ ] Draft can be edited, reviewed, approved or rejected.
- [ ] Unapproved content cannot be published.
- [ ] Approved output can be exported and reopened.

## Language and teaching quality
- [ ] Language metadata is correct.
- [ ] Competent reviewer checks spelling, terminology and meaning.
- [ ] Grade/age suitability, learning objectives and source accuracy are reviewed.
- [ ] Unsupported facts are not introduced without warning.

## Security and privacy
- [ ] Unauthorized workspace access is denied.
- [ ] Upload size and file type are validated.
- [ ] Private uploads are not exposed through public URLs.
- [ ] Logs avoid secrets and unnecessary learner information.
- [ ] Retention and deletion behavior are documented.
- [ ] Backup and restore have been tested.

## User experience
- [ ] Tested on phone-sized screen and desktop browser.
- [ ] Loading, error and retry states are understandable.
- [ ] Keyboard navigation and labels are checked.
- [ ] Captions/transcripts or text alternatives are available where needed.
- [ ] Low-bandwidth behavior is assessed.

## Release decision
- [ ] Critical defects are fixed or explicitly accepted by project owner.
- [ ] Known limitations and dependencies are documented.
- [ ] Rollback procedure is available.
- [ ] Release notes describe only verified features.
