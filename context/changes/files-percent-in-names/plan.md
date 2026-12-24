# A % in a file name breaks folder listing and the trigger — Implementation Plan

## Overview

`relativePathFromFilesHref` (`nodes/NextcloudFiles/shared/filesPaths.ts:65`) decodes a WebDAV href twice: once for the whole href, then again for each path segment. Because of this, a `%` in a file name either throws or gets lost. This plan changes the function so each href is decoded exactly once, per segment. It adds regression tests for the two names from issue #119 (`100% done.txt` and a literal `a%20b.txt`), covering **Folder List**, the folder picker and the **Files Trigger**.

Complexity: **LOW**. The fix is one pure function with one production caller (`parseDirectoryListingFromMultistatus`), plus a re-export. The only non-local effect is on Files Trigger snapshots that already exist (see Q3). The test surface is three suites that already exist and one live e2e file. 4 decisions examined, listed under References → Decisions.

## Current State Analysis

- `relativePathFromFilesHref` calls `decodeDavHref(href)`, which wraps `decodeURIComponent` in a try/catch and returns the raw href if decoding throws. It then finds `/remote.php/dav/files/{username}/` in the **decoded** string, splits the tail on `/`, and calls `decodeURIComponent` on every segment again with **no** try/catch (`filesPaths.ts:78`, `:86`). The fallback branch, used when the username marker is not found, has the same flaw.
  - `100% done.txt` arrives as `…/100%25%20done.txt`. The first decode gives `100% done.txt`, and the second decode throws `URIError: URI malformed`. `parseDirectoryListingFromMultistatus` does not catch it, `listFolder` turns it into a failed result, and `unwrapResult` throws. So the whole listing fails.
  - `a%20b.txt` arrives as `…/a%2520b.txt`. The first decode gives `a%20b.txt` and the second gives `a b.txt`, which is the wrong path. Any later action on that path (download, move, delete) then targets a file that does not exist.
- The single production caller is `parseDirectoryListingFromMultistatus` (`nodes/NextcloudFiles/repositories/FilesFolder.repository.ts:70`), which `listFolder` uses. `listFolder` feeds:
  - **Folder List**: `nodes/NextcloudFiles/resources/folder/list.ts`.
  - The **folder/path picker**: `loadDirectoryListing` in `nodes/NextcloudFiles/GenericFunctions.ts:62`, used by `nodes/NextcloudFiles/listSearch/getFolders.ts` and `nodes/NextcloudFilesTrigger/listSearch/getFolders.ts`.
  - The **Files Trigger** poll: `nodes/NextcloudFilesTrigger/pollDirectory.ts`, also through `loadDirectoryListing`.
- `DirectoryEntry.href` keeps the raw (encoded) href. Only `path` and `basename` are affected.
- Existing tests:
  - `GenericFunctions.test.ts:105` covers plain names and `日本`.
  - `FilesFolder.repository.test.ts` covers `report%20file.pdf`.
  - `NextcloudFilesTrigger.poll.test.ts` mocks `loadDirectoryListing`, so its tests never run the parser.
  - No test has a `%25` in an href.
- Calendar (`nodes/NextcloudCalendar/GenericFunctions.ts:139`, `:285`) decodes once: either the whole href or the raw segments. It does not have this bug, and it is out of scope.

## Desired End State

- Every href segment is percent-decoded exactly once. `…/100%25%20done.txt` → `/100% done.txt`, and `…/a%2520b.txt` → `/a%20b.txt`.
- A folder that contains either file lists successfully in **Folder List**, in the folder picker and in **Files Trigger** polls. The trigger emits the file under its real name.
- A segment that is not valid percent-encoding (a server sending a raw `%`) no longer fails the listing. That segment is kept as received (PR thread Q1, answered from profile).
- Regression tests cover both names at the parser, Folder List and Files Trigger levels, all through the production parser. A live e2e test proves the same against a real Nextcloud.

### Key Discoveries:

- The second `decodeURIComponent` sits outside the try/catch, so one bad name fails the whole listing: `filesPaths.ts:76-79`, `:83-87`.
- The username marker is matched against the decoded href (`filesPaths.ts:66-68`). After the fix, matching has to work on the encoded href. The user segment is decoded and then compared case-insensitively, so usernames with encoded characters (`alice%40example.com`) still match, just as they do today.
- `FilesClient` sends every request through `context.helpers.httpRequestWithAuthentication` (`files.client.ts:243`). A test context that stubs this helper with multistatus XML therefore runs `listFolder` → parser for real (pattern: `nodes/NextcloudCalendar/test/authWiring.test.ts:39`).
- Files Trigger snapshot keys are `DirectoryEntry.path` values. The trigger has no delete event (`classifyDirectoryChanges.ts:12`).
- E2E runs are opt-in: `.github/workflows/e2e.yml` runs on the `e2e` PR label, weekly, or on manual dispatch. `test/e2e/files-oauth2.e2e.test.ts` already drives Files create/list and the getFolders picker through a live n8n.

## What We're NOT Doing

- Calendar href parsing. It decodes once already.
- Decoding XML entities in `<d:href>` text (`parseTagValue`). Nextcloud/Sabre percent-encodes `&`, `<` and `>` in hrefs, so no entities show up there.
- Migrating or re-keying existing Files Trigger snapshots (decided — PR thread Q3, option 1).
- Changing `buildFilesUrl`. Outbound encoding is already per-segment and correct.

## Implementation Approach

Parse the **raw** href. Trim it, find the files-root marker case-insensitively, take the tail, split it on `/` and drop empty segments. Then decode each segment once with a tolerant helper. The first decoded segment is the DAV user. If it equals `username` (case-insensitive), the remaining segments form the path. If it does not, keep today's fallback, which still returns the segments after the user segment. The function signature and return contract stay the same.

## Phase 1: Single-decode parser and regression tests

### Overview

Fix `relativePathFromFilesHref` and prove the fix at the parser, Folder List and Files Trigger levels without a live server.

### Changes Required:

#### 1. Href parser

**File**: `nodes/NextcloudFiles/shared/filesPaths.ts`

**Intent**: Decode each href segment exactly once, after splitting the raw href, so that `%25` and `%2520` keep their meaning and an invalid escape cannot fail a listing.

**Contract**: `relativePathFromFilesHref(href: string, username: string): string | undefined` keeps its signature:
- `undefined` when the files-root marker is absent.
- `'/'` for the user root.
- Otherwise `/{decoded segments joined by '/'}`, with no trailing slash.

A segment-level helper (for example `decodeHrefSegment`) returns the raw segment when `decodeURIComponent` throws. The whole-href `decodeDavHref` is no longer used here; remove it if nothing else uses it.

#### 2. Parser unit tests

**File**: `nodes/NextcloudFiles/test/GenericFunctions.test.ts`

**Intent**: Pin the single-decode contract.

**Contract**: New cases:
- `…/alice/100%25%20done.txt` → `/100% done.txt`.
- `…/alice/a%2520b.txt` → `/a%20b.txt`.
- A nested folder with a `%` (`…/alice/50%25/x.txt` → `/50%/x.txt`).
- An absolute URL form.
- An encoded username (`…/files/alice%40example.com/a.txt` with username `alice@example.com` → `/a.txt`).
- A raw invalid escape (`…/alice/100%.txt` → `/100%.txt`, no throw).

The existing cases stay green.

#### 3. Multistatus parser test

**File**: `nodes/NextcloudFiles/test/FilesFolder.repository.test.ts`

**Intent**: Show that a listing containing both names parses in full, and that the self-response of a folder with `%` in its name is still skipped.

**Contract**: A fixture listing `/Reports%2550` (self) with children `100%25%20done.txt` and `a%2520b.txt`. `parseDirectoryListingFromMultistatus(xml, 'alice', '/Reports%50')` returns exactly the two children with `path` / `basename` `'/Reports%50/100% done.txt'` / `'100% done.txt'` and `'/Reports%50/a%20b.txt'` / `'a%20b.txt'`. `href` stays raw.

#### 4. Folder List regression

**File**: `nodes/NextcloudFiles/test/NextcloudFiles.execute.test.ts` (or a new `folderList.percent.test.ts` beside it)

**Intent**: Run the Files node's `folder` / `list` operation end to end through `execute`. Only `helpers.httpRequestWithAuthentication` is stubbed, and it returns the fixture XML (profile Q1: production code path).

**Contract**: The output items include `{ path: '/…/100% done.txt', basename: '100% done.txt' }` and `{ path: '/…/a%20b.txt', basename: 'a%20b.txt' }`, and no item carries an `error`. The PROPFIND URL that the stub receives is the per-segment-encoded folder URL.

#### 5. Folder picker regression

**File**: `nodes/NextcloudFiles/test/GenericFunctions.test.ts` (next to the existing listSearch tests), or the getFolders test if one exists

**Intent**: The picker shares the parser, so check that a folder whose name contains `%` appears with its real name (for example `/50%`) and with a value that round-trips through `buildFilesUrl`.

**Contract**: Call `getFolders` (`nodes/NextcloudFiles/listSearch/getFolders.ts`) with a load-options context that provides `getCredentials`, `getNodeParameter` (`resource`, `operation`, `authentication`) and `helpers.httpRequestWithAuthentication`. The result contains `{ value: '/50%' }`. The picker crawls recursively (`collectPathEntriesRecursive`, `GenericFunctions.ts:158`), so the HTTP stub answers **by URL**: the root multistatus lists `50%25/`, the `…/alice/50%25` URL returns a listing with only its self-response, and any other URL fails the test. That the second PROPFIND targets `…/50%25` is the round-trip check. Call `clearPathListSearchCache()` in `beforeEach`, because the module-level cache is keyed by credentials, resource, operation and filter.

#### 6. Files Trigger regression

**File**: `nodes/NextcloudFilesTrigger/test/NextcloudFilesTrigger.poll.test.ts`

**Intent**: Add a `describe` that does **not** use the mocked `loadDirectoryListing`. It stubs `helpers.httpRequestWithAuthentication` on the poll context instead, so the real `listFolder` → parser path runs. It checks that a poll over a folder containing both names emits `fileCreated` for `/Documents/100% done.txt` and `/Documents/a%20b.txt`, and that the snapshot keys use those exact paths.

**Contract**: `FilesClient.fromN8nContext` resolves credentials through `getNextcloudCredentials` (`nodes/shared/nextcloudCredentials.ts:142`), not through the mocked `GenericFunctions.getCredentials`. The poll context therefore also needs `getCredentials` and an `authentication` parameter (default `basicAuth`); today's `createPollContext` throws on unknown parameters. It also needs `helpers.httpRequestWithAuthentication`. The current module-level `vi.mock` of `GenericFunctions` replaces `loadDirectoryListing` for the whole file. The new case either restores the real implementation (`vi.mocked(loadDirectoryListing).mockImplementation(actual.loadDirectoryListing)`) or lives in a separate test file with no module mock. The implementer chooses whichever keeps the suites independent.

#### 7. Changelog

**File**: `CHANGELOG.md`

**Intent**: Add a user-facing **Fixed** entry under `[Unreleased]`: file and folder names that contain `%` now list correctly in Folder List, the folder picker and the Files Trigger. Add the upgrade note on existing trigger snapshots (decided — PR thread Q3, option 1).

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including the new parser, multistatus, Folder List, picker and Files Trigger cases: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build passes: `npm run build`
- The new tests fail on the pre-fix parser. Check this by running them against `main`'s `filesPaths.ts`: expect a `URIError` for `100% done.txt` and `a b.txt` for `a%20b.txt`.

#### Manual Verification:

No manual step in this phase: Phase 2 automates the live-server check.

**Implementation Note**: In `--auto` runs, do not stop at a manual gate. List anything not automated under **Manual checks for Kacper** in the PR.

---

## Phase 2: Live e2e for % names

### Overview

Prove the fix against a real Nextcloud through a real n8n (profile Q2/Q3). Seed both files over WebDAV and check that Folder List and the getFolders picker return them by their real names.

### Changes Required:

#### 1. Files e2e case

**File**: `test/e2e/files-oauth2.e2e.test.ts` (Basic Auth group, or a new `files-percent-names.e2e.test.ts` using the same helpers)

**Intent**: In a fresh folder (for example `e2e-percent-<run id>/50%`), seed `100% done.txt` and `a%20b.txt`. Run Folder List on that folder and the getFolders picker on its parent through n8n. Assert that the workflow finishes and that both names (and the `50%` folder) come back exactly. Clean up afterwards.

**Contract**: The e2e harness has no binary-input workflow today, and this change is about listing, not upload. So seed the folder and files in the test setup with direct WebDAV `MKCOL` / `PUT` requests to the Nextcloud container (Basic Auth, per-segment `encodeURIComponent`). The hrefs that come back are then encoded by Nextcloud itself, which is the point of the test. Only the listing and the picker run through n8n. Reuse `test/e2e/n8n.ts` and `test/e2e/nextcloud.ts` helpers. Follow profile Q3: assertions on real conditions, never timeouts, and tests that are independent of each other.

### Success Criteria:

#### Automated Verification:

- E2E suite passes locally or in CI with the `e2e` label: `npm run test:e2e`
- `npm test`, `npm run lint`, `npm run lint:safety` and `npm run build` still pass

#### Manual Verification:

- Optional: in a real n8n, create a Files Trigger on a folder, add `100% done.txt`, and see one `fileCreated` with the correct name. This is not covered by e2e, because trigger polling is not driven in the e2e harness.

---

## Testing Strategy

### Unit Tests:

- The single-decode contract on `relativePathFromFilesHref`: `%25`, `%2520`, a nested `%` folder, an absolute URL, an encoded username, and an invalid raw `%`.
- The multistatus parse skips the self-response of a `%`-named folder.

### Integration Tests:

- The Folder List `execute`, the picker and the Files Trigger poll, each running the real `listFolder` and parser with only the n8n HTTP helper stubbed.
- Live e2e: seed via WebDAV, then list and pick through n8n + Nextcloud in Docker.

### Manual Testing Steps:

1. (Optional) Files Trigger on a real instance with `100% done.txt`. Expect one `fileCreated` with the right path.

## Migration Notes

Existing Files Trigger snapshots store paths that the old parser produced. For names without a valid `%XX` sequence nothing changes. A name that contains a literal valid `%XX` (`a%20b.txt`) was stored as `/a b.txt` and now lists as `/a%20b.txt`. On the first poll after upgrade the trigger emits one `fileCreated` (or `folderCreated`) for it. The stale key is dropped when the snapshot is rewritten. The trigger has no delete event, so nothing else fires. Folders that contain a `%`-followed-by-non-hex name (`100% done.txt`) could not be listed before, so no snapshot exists for them. Plan: accept this and document it in the CHANGELOG (decided — PR thread Q3, option 1).

## References

- Issue: #119
- Parser: `nodes/NextcloudFiles/shared/filesPaths.ts:65`
- Caller: `nodes/NextcloudFiles/repositories/FilesFolder.repository.ts:70`
- Trigger poll: `nodes/NextcloudFilesTrigger/pollDirectory.ts`
- HTTP stub pattern: `nodes/NextcloudCalendar/test/authWiring.test.ts:39`

### Decisions

| # | Decision | Choice | Source |
|---|---|---|---|
| Q1 | Segment that is not valid percent-encoding | Keep the raw segment, do not fail the listing | Profile Q6 (resolved thread) |
| Q2 | Test level for Folder List / Trigger regression | Through the production parser, stubbing only the n8n HTTP helper | Profile Q1 (resolved thread) |
| Q3 | Existing trigger snapshots with literal `%XX` names | Accept one `*Created` event after upgrade, documented in CHANGELOG | Kacper — PR thread Q3 (option 1) |
| Q4 | Live e2e coverage | Add a Phase 2 e2e case | Profile Q2/Q3 (resolved thread) |

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Single-decode parser and regression tests

#### Automated

- [ ] 1.1 Unit tests pass, including the new parser, multistatus, Folder List, picker and Files Trigger cases
- [ ] 1.2 Lint passes
- [ ] 1.3 Safety lint passes
- [ ] 1.4 Build passes
- [ ] 1.5 The new tests fail on the pre-fix parser

### Phase 2: Live e2e for % names

#### Automated

- [ ] 2.1 E2E suite passes locally or in CI with the `e2e` label
- [ ] 2.2 npm test, lint, safety lint and build still pass

#### Manual

- [ ] 2.3 Optional: Files Trigger on a real instance emits one fileCreated for 100% done.txt with the correct name
