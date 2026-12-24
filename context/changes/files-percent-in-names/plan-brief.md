# A % in a file name breaks folder listing and the trigger — Plan Brief

> Full plan: `context/changes/files-percent-in-names/plan.md`

## What & Why

`relativePathFromFilesHref` decodes a WebDAV href and then decodes each segment again. Because of that, `100% done.txt` throws `URIError` and fails the whole folder listing, and a file literally named `a%20b.txt` is reported as `a b.txt`. Folder List, the folder picker and the Files Trigger all share this parser (#119).

## Starting Point

There is one parser (`nodes/NextcloudFiles/shared/filesPaths.ts:65`) with one caller, `parseDirectoryListingFromMultistatus`, which every listing path uses. No test has a `%25` in an href. The Files Trigger poll tests mock the listing, so they never reach the parser.

## Desired End State

Each href segment is decoded exactly once. Folders that contain either name list correctly in Folder List, the picker and the trigger. Regression tests that run the production parser cover both names at every one of these levels, and a live e2e test covers them against a real Nextcloud.

**Complexity: LOW.** One pure function and one caller. The only non-local effect is on existing trigger snapshots (Q3). 4 decisions examined.

## Key Decisions Made

| Decision | Choice | Why | Source |
|---|---|---|---|
| Decode strategy | Split the raw href, then decode each segment once; match the user segment after decoding | Decoding is idempotent only once, and encoded usernames keep matching | Plan |
| Invalid escape in a segment (Q1) | Keep the raw segment, no throw | Tolerant inbound parsing; one odd name must not fail a listing | Profile Q6 |
| Regression test level (Q2) | Folder List / picker / trigger through the real parser; stub only `httpRequestWithAuthentication` | Tests must exercise the production path | Profile Q1 |
| Existing trigger snapshots with literal `%XX` names (Q3) | Accept one `*Created` event after upgrade; note it in the CHANGELOG | Affects only names with a literal valid `%XX`; re-seeding or re-keying would hide real changes or is lossy | Kacper (PR thread Q3, option 1) |
| Live e2e (Q4) | Phase 2 adds a seed (WebDAV) + list + picker e2e case | Automated checks over manual ones; the critical path gets e2e | Profile Q2/Q3 |

## Scope

**In scope:** the parser fix; parser, multistatus, Folder List, picker and Files Trigger regression tests; a CHANGELOG entry; a live e2e case.

**Out of scope:** Calendar href parsing (it already decodes once); XML entity decoding in `<d:href>`; snapshot migration; outbound URL building (already correct).

## Architecture / Approach

Trim the raw href and find `/remote.php/dav/files/` case-insensitively. Split the tail on `/` and decode each segment with a tolerant helper. The first segment is the user, and the rest is the path. The signature and return contract stay the same, so every caller is fixed with no change on its side.

## Phases at a Glance

| Phase | What it delivers | Key risk |
|---|---|---|
| 1. Single-decode parser and regression tests | Fixed parser; tests at parser, Folder List, picker and Files Trigger levels; CHANGELOG | The trigger test must bypass the file-level `loadDirectoryListing` mock |
| 2. Live e2e for % names | Seed + list + picker e2e against Docker Nextcloud | E2E runs only with the `e2e` label or locally with Docker |

**Prerequisites:** none beyond `main` @ 2ee1820.
**Estimated effort:** ~2 short sessions.

## Open Risks & Assumptions

- Q3 (accepted by Kacper): after upgrade, trigger users with literal `%XX` names get one extra `*Created` event per such file.
- Assumes Nextcloud/Sabre always percent-encodes `%` in hrefs. A raw `%` is tolerated (Q1) but only fixable on the server side.

## Success Criteria (Summary)

- A folder with `100% done.txt` lists, and the trigger fires for it.
- `a%20b.txt` keeps its exact name everywhere.
- `npm test`, lint, build and e2e are green.
