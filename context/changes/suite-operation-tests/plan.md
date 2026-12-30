# Operation Tests Through `execute` Implementation Plan

## Overview

Every operation of the five action/poll nodes gets a unit test that runs the node's real
`execute()` (or `poll()`), with only `helpers.httpRequestWithAuthentication` faked. Each test
checks the request the node sends (method, URL, headers, body) and the output it builds
(json, binary, `pairedItem`), using two input items with different parameters. The fake
replies are recorded from a real Nextcloud, not generated from the code's own types.
(Feature issue #120.)

## Current State Analysis

- **No test runs a successful operation through `execute`.** The `*.execute.test.ts` files
  for Deck, Files and News check only that unsupported operations dispatch per item
  (`nodes/NextcloudDeck/test/NextcloudDeck.execute.test.ts:47`). The `authWiring` tests run
  `execute` only to check that secrets are scrubbed on error. Calendar has no `execute` test,
  and `getCalendars` has no test.
- **Repository tests sit one layer too low.** They fake the client and check the arguments
  passed to it, never the HTTP options. This is why the 2026-12-23 audit could flip
  Calendar Delete and Files Delete to `GET` with every test still green: 1 of 16 faults
  in `resources/` and 4 of 12 in `repositories/` were caught.
- **Some tests check only their own canned reply.** The mock returns X and the test asserts X:
  - Deck: `DeckBoard.repository.test.ts` createBoard (:110-127), `DeckCard.repository.test.ts`
    getCard (:82-100) and the `reorderCard` stub (:62-80, mocks `undefined`, hiding #118),
    `DeckStack.repository.test.ts` createStack (:32-53).
  - News: `NewsFolder.repository.test.ts` getFolders (:25) and createFolder (:54),
    `NewsFeed.repository.test.ts` getFeeds (:49-64), `GenericFunctions.test.ts`
    loadFolders/loadFeeds (:119-145, :147-170).
  - Files: `FilesShare.repository.test.ts` deleteShare (:109-124), and
    `validateSharePassword.test.ts:22-51`, which never checks the validate URL or body.
  - **Not canned-only (keep):** these cover failure or edge paths that a happy-path
    operations test does not reach:
    - NewsFolder :40 (an unknown envelope is rejected) and :69 (an empty create envelope);
    - FilesShare :85-107 (an OCS failure inside HTTP 200 shows the server message);
    - FilesFolder :88-101 (a client error passes through);
    - itemGetAll :220-242 (an empty list gives `{items:[], nextOffset:null}`).
- **The Files Trigger test never calls `poll()`.** It `vi.mock`s `loadDirectoryListing` and
  `getCredentials` and runs one `runDirectoryPoll` on seeded state
  (`nodes/NextcloudFilesTrigger/test/NextcloudFilesTrigger.poll.test.ts:19-26`). Nothing
  checks that the snapshot is saved (`pollDirectory.ts:272`), so a second poll with no
  change could emit the same change again unnoticed.
- **All transport goes through one helper.** Deck, News and Files send everything through
  their clients (`deck.client.ts`, `news.client.ts`, `files.client.ts`). Calendar still uses
  `nextcloudRequest` (`nodes/NextcloudCalendar/GenericFunctions.ts:182-207`). All four end in
  `helpers.httpRequestWithAuthentication`, so a fake of that one helper covers the full
  production path: parameters → resource → repository/GenericFunctions → client → HTTP
  options, and reply → parse → output.
- **Realistic replies already have a source.** The e2e stack (`test/e2e/compose.yml`,
  `nextcloud:35.0.4-apache`, Deck and News installed by `globalSetup.ts`) already records
  raw News and OCS replies in `action-responses.e2e.test.ts` (`raw()`, `E2E_EVIDENCE`). No
  raw reply is committed today. The pin-data in `test/fixtures/pin-data/` is built from
  entity types (parsed output), so it cannot catch a wrong assumption about the API.
- **CI gained a "would the tests notice?" check** (`.github/workflows/change-checks.yml`,
  `scripts/change_checks.py`). It swaps the old production code under changed tests and
  flags tests that still pass. In this change only tests and fixtures move, so the swap has
  nothing to undo. The phase fault lists below do that job by hand. Editing `e2e.yml` shows
  up as a LOOK ("edits the checks themselves"), not a STOP.
- **Calendar changed on `main` since the issue's audit** (`ics-date-time-correctness-*` and
  `calendar-allday-update-default`):
  - Update Fields `allDay` is now an option, `keep` / `allDay` / `timed`
    (`resources/event/index.ts`).
  - Dates go through `IcsDateValue` (`ics/values/`).
  - Calendar URLs must be on the credential's origin (`GenericFunctions.ts:240`,
    `assertSameOrigin`).
  - New tests call `eventUpdate` directly with HTTP faked (`test/eventUpdate.test.ts`).
    They assert the PUT body for every date mode but not the method, URL or headers. They
    test ICS patch rules, not canned replies, so they stay.

## Desired End State

- Every operation in the issue's scope has at least one test that goes through `execute`
  or `poll`:
  - Calendar: create, get, update, delete, Get Many, and the `getCalendars` picker.
  - Deck: board create/get/getAll/update/delete, stack create/getAll, and card
    create/get/getAll/update/delete/move, plus the `getBoards`/`getStacks` pickers.
  - Files: file upload/download/copy/move/delete, folder create/list/copy/move/delete, and
    share create/getAll/update/delete, plus the `getFolders` picker.
  - News: folder create/getAll/rename/delete, feed create/getAll/delete/move/rename/markRead/
    favicon, item getAll, and the 8 item mark actions, plus the `getFeeds`/`getFolders`
    pickers.
  - Files Trigger: two consecutive polls, the first with a change and the second without.
- Each test:
  - uses ≥ 2 input items with different parameters;
  - asserts every request in order (method, URL, headers, body);
  - asserts every output item (json, binary metadata where relevant, `pairedItem`).
- Replies come from committed raw fixtures recorded against the e2e Nextcloud
  (`test/fixtures/replies/`), with a documented way to re-record them.
- The canned-reply-only tests listed above are deleted or rewritten to check the request.
- A hand-made fault in any operation's method, URL, header, body or item index fails at
  least one test. Each phase checks this with a list of injected faults recorded in its PR.
- `npm test`, `npm run lint`, `npm run lint:safety` and `npm run build` pass.

### Key Discoveries:

- **Test helpers outside the build.** `tsconfig.json` excludes `nodes/**/test/**` and
  `eslint.safety.config.mjs:20` ignores `**/test/**`. A non-test helper in
  `nodes/shared/test/` is therefore never built or published.
- **Options objects are not uniform.** The request options differ per client:
  - Deck: `{method,url,headers,json:true[,body]}`.
  - News: also sends an `encoding` key, often `undefined`.
  - Files: also sends `encoding` and `ignoreHttpStatusErrors`.
  - Calendar: always sends a `body` key plus `returnFullResponse:false`.

  Assert method/url/headers/body exactly and ignore the transport-only keys. The exceptions
  are the binary downloads (`encoding:'arraybuffer'`, `json:false`), which the tests must pin.
- **Two `getNodeParameter` conventions.** Credentials are read with
  `getNodeParameter('authentication', 0, 'basicAuth')` on every client creation. Locators are
  read with `{extractValue:true}` (`nodes/*/resources/shared/resolveInput.ts`). The fake
  parameter reader must return the default for `authentication` and unwrap `{mode,value}`
  when `extractValue` is set.
- **Helpers beyond HTTP.** Binary operations also call `helpers.prepareBinaryData` (Files
  download, News favicon) or `helpers.getBinaryDataBuffer` plus `items[i].binary` (Files
  upload). These are n8n's own binary helpers, not Nextcloud I/O. The harness supplies
  simple recording versions of them. The issue's "only `httpRequestWithAuthentication`
  faked" means no project module is mocked.
- **Calendar output is not deterministic.** The event id comes from `Date.now()`
  (`resources/event/create.ts:29`). The UID and DTSTAMP are set at
  `nodes/NextcloudCalendar/ics/build.ts:25,32`. Calendar tests need `vi.useFakeTimers()` with
  a fixed system time.
- **Recorded hrefs name the user.** They are host-relative with the e2e user
  (`/remote.php/dav/files/admin/…`, `/remote.php/dav/calendars/admin/…`). The harness
  credentials must use `username: 'admin'` and a fixed `baseUrl`.
- **Known bugs these tests will hit**, with the code that causes each:
  - #118 Deck Card Move: the reorder reply is a card list and `parseEmpty` rejects it
    (`DeckCard.repository.ts:254`, `shared/apiResult.ts:26-31`).
  - #122 Deck empty Get Many reports "not supported" (`NextcloudDeck.node.ts:188-194`).
  - #119 a `%` in a Files name breaks decoding (`NextcloudFiles/shared/filesPaths.ts:65-93`).
  - #121 Calendar Get Many filters on the wrong DTSTART
    (`parseDtStartFromIcs`, `NextcloudCalendar/GenericFunctions.ts:376`; still reads TZID
    wall time as UTC).
  - #123 News Oldest First `nextOffset` (`NextcloudNews/resources/item/getAll.ts:24-33`).

## What We're NOT Doing

- **No production code changes.** A bug a new test exposes goes to its own issue. The five
  known ones already have issues (PR thread Q3, resolved by profile S2).
- **No mutation-testing tool** such as Stryker: no new dependency (profile Q8, S3). Fault
  injection is a scripted manual step per phase (PR thread Q4).
- **The News Trigger is out of scope.** The issue does not list it, and it already has a
  949-line poll test.
- **Error paths for every operation are out of scope.** Only the existing error-scrubbing
  tests stay. A per-operation 4xx/5xx matrix is a possible follow-up.
  *Addendum (feature review F1, 2026-12-30):* the Phase 3 and Phase 4 technical reviews added
  refused-operation cases for Files (`NextcloudFiles.operations.test.ts:1303`) and Calendar
  (`NextcloudCalendar.operations.test.ts:818`). Each checks that a refused call fails instead
  of reporting success. They are accepted as built. The same cases for Deck and News, and
  every app's input guards, stay in #173.
- **No change to the e2e suite's assertions.** The recording only adds an opt-in mode.
- **Pin-data factories stay as they are.** They serve the editor pin-data feature, not
  these tests.
- **No migration of Calendar to a client/repository layer.** That is `refactor-current-apis`
  Phase 3. These tests are written to survive it.

## Implementation Approach

1. Build one shared harness first and prove it on one node (Deck), as the issue suggests.
2. Add one phase per remaining node. Each phase records its replies, writes the operation
   tests, deletes or rewrites that node's canned-reply tests, and runs a fault-injection
   check.
3. Files Trigger joins the Files phase, because it reuses the Files PROPFIND fixtures and
   client.
4. Calendar goes last, so the pattern is settled before the node with the oddest transport.

**Reply fixtures** are recorded from the e2e Nextcloud 35.0.4 by an opt-in recording test
(`RECORD_REPLIES=1`) and committed as raw bodies (decided, PR thread Q1). The agent host has no
Docker access, so recording runs in the GitHub `E2E` workflow and the fixtures come back as a
run artifact (see Phase 1 §2). A fixture is
the HTTP reply body exactly as `httpRequestWithAuthentication` would hand it to the client:
parsed JSON for `json:true` requests, a string for XML/ICS, and bytes for binary. Volatile
values (ids, etags, timestamps) stay as recorded. Tests take ids from the fixture rather
than hard-coding them.

**Known-bug cases** are written with the correct expectation and marked `it.skip`, with the
issue number in the title (decided, PR thread Q2). Right above each one goes a comment
`// TODO(#<issue>): unskip when <issue> is fixed — <one-line symptom>`. The suite stays green,
and vitest reports the skipped count on every run, so the gap stays visible. A skipped test
does not fail when the fix lands. So that the fixer finds it, each phase PR comments on each
bug issue it touches with the test file and test name, and
`grep -rn "TODO(#" nodes/*/test` lists them all.

## Design Pattern

**Pattern**: none. The change adds tests and one shared test helper (a fake n8n context).
It does not change how production code is built.

**Why here**: The production layers it exercises already exist: client and repository for
Deck/News/Files, `GenericFunctions` for Calendar. The helper is plain test setup used by four
test files. Naming a pattern for it would add a structure the code does not need.

**Already used in**: The fake context follows the existing per-test mocks, for example
`nodes/NextcloudDeck/test/NextcloudDeck.execute.test.ts:14`. It gathers them into one module.

| ID | What the finished code must show | Checked by |
| --- | --- | --- |
| D1 | No `*.operations.test.ts` calls `vi.mock` or `vi.spyOn` on a project module; the only network fake is the harness's `httpRequestWithAuthentication` | Phase 1–4 automated: `! grep -nE "vi\.(mock\|spyOn)\(" nodes/*/test/*.operations.test.ts` |
| D2 | Nothing from `nodes/shared/test/` is built or published | Phase 1 automated: build, then no `shared/test` path in `dist/` |
| D3 | The harness itself fails a test on an extra request, an unconsumed reply, or a parameter read for an item that does not define it | Phase 1 automated: `nodes/shared/test/harness.test.ts` |

## Critical Implementation Details

- **Harness contract.** Later phases depend on it, so its signature is fixed here:

  ```ts
  // nodes/shared/test/executeHarness.ts
  type FakeReply = unknown | Error;        // Error → the fake rejects (for error paths)
  interface HarnessInput {
    items: Array<{ params: Record<string, unknown>; binary?: Record<string, IBinaryData> }>;
    replies: FakeReply[];                 // consumed in call order; extra calls fail the test
    staticData?: IDataObject;             // poll() only
    mode?: 'manual' | 'trigger';
  }
  runExecute(node: INodeType, input: HarnessInput): Promise<{
    output: INodeExecutionData[][];
    requests: Array<{ credentialName: string; method; url; headers; body; options }>;
    binaryCalls: Array<{ fileName?: string; mimeType?: string; buffer: Buffer }>;
  }>;
  runPoll(node: INodeType, input: HarnessInput): Promise<{ output; requests; staticData }>;
  runListSearch(fn, input & { currentParams?: Record<string, unknown> }): Promise<{ result; requests }>;
  loadReply(app: 'deck'|'news'|'files'|'calendar', name: string): unknown; // reads test/fixtures/replies
  ```

  - **Unexpected calls fail.** A request beyond the queued replies throws, and an
    unconsumed reply fails the test. This catches extra or missing requests.
  - **Unknown parameters fail.** `getNodeParameter` throws for a parameter the item does not
    define, unless the caller passes a default. This catches reads at the wrong item index:
    item 1's parameters differ from item 0's.
  - **Credentials** are basic `{baseUrl:'https://cloud.example.com', username:'admin',
    appPassword:'test-app-password'}`.
  - **The whole context surface the nodes touch** (verified in plan review F1):
    - `getInputData` (Files upload also reads `items[i].binary`);
    - `getNodeParameter`;
    - `getCredentials`;
    - `continueOnFail` (default `false`; settable per run for error paths);
    - `getNode` (every `NodeOperationError`/`NodeApiError`);
    - `helpers.httpRequestWithAuthentication`, `helpers.prepareBinaryData` and
      `helpers.getBinaryDataBuffer`.

    `runPoll` adds `getWorkflowStaticData('node')`, `getMode`, a no-op `logger.debug`
    and `helpers.returnJsonArray`. `runListSearch` adds `getCurrentNodeParameter`
    (Deck `getStacks` reads `board`, News `getFeeds` reads `folderFilter`).
  - **The pickers call `getNodeParameter` in the load-options form** `(name, fallback?,
    options?)`, with no item index. Credentials call it as
    `getNodeParameter('authentication', 0, 'basicAuth')`, which in that form passes `0` as
    the fallback. Files `getFolders` also reads `resource`/`operation`. The listSearch fake
    therefore takes `(name, fallback, options)`. It returns `'basicAuth'` for
    `authentication` and values from `currentParams` for the rest, and throws for anything
    else. The rest are the parameters the picker tests set, plus `resource`/`operation` for
    Files `getFolders`.
- **Pin the binary download options.** For Files download and News favicon, the tests must
  assert `encoding:'arraybuffer'` and `json:false`. Without them n8n decodes the bytes as
  UTF-8, so these keys are part of the contract.
- **Calendar timezone.** Calendar expectations must not depend on the machine's `TZ`. Pin
  time with fake timers, and give `start`/`end` as ISO strings with an offset.
- **Calendar origin.** Calendar parameters given as absolute URLs must use the harness
  `baseUrl` origin, or `assertSameOrigin` rejects them before any request.

## Phase 1: Harness, reply recording, and Deck

### Overview

Build the shared harness and the reply recorder, record the Deck replies, and cover every
Deck operation and picker. Delete Deck's canned-reply tests.

### Changes Required:

#### 1. Execute/poll harness

**File**: `nodes/shared/test/executeHarness.ts` (new; not a `*.test.ts`, excluded from build)

**Intent**: Give every node test one way to run the real `execute`, `poll` and listSearch
functions against queued replies, and to read back every request and output.

**Contract**: As in *Critical Implementation Details*. Add a `harness.test.ts` next to it
that covers the strictness rules (extra request, unconsumed reply, unknown parameter,
`extractValue` unwrapping), so later phases can trust it.

#### 2. Reply recorder and fixtures

**File**:
- `test/e2e/record-replies.e2e.test.ts` (new)
- `test/e2e/http.ts` (text-body variant of the raw call, if missing)
- `.github/workflows/e2e.yml` (`record_replies` dispatch input and artifact upload)
- `test/fixtures/replies/README.md` (new)
- `test/fixtures/replies/deck/*.json`

**Intent**:
- Record the raw Nextcloud replies each operation's requests receive. The suite runs only
  when `RECORD_REPLIES=1`; otherwise it is skipped, so the normal e2e run is unchanged.
- The recorder uses the same requests the nodes send: same methods and paths, same bodies.
- It writes one file per reply with a small header: the request, the status, and the
  Nextcloud version.

**Contract**:
- **Where it runs.** `.github/workflows/e2e.yml` gets a `workflow_dispatch` boolean input
  `record_replies`. When true, the job runs `RECORD_REPLIES=1 npm run test:e2e -- record-replies`
  instead of the full suite, then uploads `test/fixtures/replies/` with
  `actions/upload-artifact` as `reply-fixtures`. The scheduled and labelled runs are unchanged.
  The implementer dispatches it on the phase branch and commits the downloaded files. Locally,
  anyone with Docker can run the same command.
- Layout: `test/fixtures/replies/<app>/<operation>[.<variant>].<json|xml|ics|bin>`.
- The README states the Nextcloud image (`nextcloud:35.0.4-apache`), the record command
  (`RECORD_REPLIES=1 npm run test:e2e -- record-replies`), and the rule that fixtures are
  re-recorded, never hand-edited.
- Deck set:
  - boards list, board get/create/update/delete;
  - stacks list (with cards), stack create;
  - card get/create/update/delete/reorder;
  - an empty boards list and an empty stacks list.

#### 3. Deck operation tests

**File**: `nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts` (new)

**Intent**: Cover every Deck operation and the two pickers through the harness.

**Contract**:
- **Input items.** Each operation uses 2 items with different board, stack or card ids and
  different titles.
- **Requests.** Assert each call in order, for example card get = GET stacks, then GET card.
  Card update = GET stacks, GET card, PUT with the full body `{title, description, type,
  owner, order, duedate}`. Board update = GET, then PUT `{title, color, archived}`.
- **Outputs.** Assert outputs, including string ids in the delete/move output, and
  `pairedItem` `{item: 0}` / `{item: 1}`, repeated per row for list operations.
- **Known bugs.** `it.skip` cases with `TODO(#…)` comments for #118 (move with the
  recorded reorder reply; expect `{id, stackId, order, moved:true}`) and #122 (empty Get
  Many for board, stack and card). #122 leaves the empty-list output shape to #54, so its
  skipped cases assert only that the item does not fail. They do not assert the output
  shape, and the TODO says so.

#### 4. Remove Deck canned-reply tests

**File**: `nodes/NextcloudDeck/test/DeckBoard.repository.test.ts`, `DeckCard.repository.test.ts`, `DeckStack.repository.test.ts`

**Intent**: Delete the createBoard (:110-127), getCard (:82-100) and createStack (:32-53)
cases that assert only their own mock. Keep the schema tests and the request-checking
tests. The `reorderCard` stub (:62-80) mocks `undefined`, which hides #118. Delete it once
the operations test checks the reorder URL and body.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- D2: Build passes and the harness is absent from `dist/`: `npm run build && ! find dist -path '*shared/test*' | grep -q .`
- D3: Harness self-test passes: `npx vitest run nodes/shared/test/harness.test.ts`
- D1: No project-module mocks in the operations test: `! grep -nE "vi\.(mock|spyOn)\(" nodes/NextcloudDeck/test/*.operations.test.ts`
- Deck reply fixtures recorded in CI: `gh workflow run e2e.yml --ref <branch> -f record_replies=true`, then `gh run download <run> -n reply-fixtures -D test/fixtures/replies`; committed files match the artifact
- Fault check: each of the injected Deck faults fails ≥ 1 test (DELETE→GET on board delete; card update PUT body missing `owner`; `itemIndex` 0 for `title` in card create; stacks URL missing `/boards/{id}`; picker returns `id` as number); results listed in the PR

#### Manual Verification:

- Kacper reads one Deck fixture and one test and agrees the pattern is the template for new apps

**Implementation Note**: In `--auto` runs the manual step goes to the PR's *Manual checks for Kacper*.

---

## Phase 2: News

### Overview

Record the News replies and cover every News operation and picker. Delete or rewrite News's
canned-reply tests.

### Changes Required:

#### 1. News fixtures

**File**: `test/e2e/record-replies.e2e.test.ts`, `test/fixtures/replies/news/*`

**Intent**: Record the replies for:
- folders list/create/rename/delete;
- feeds list/create/delete/move/rename/read;
- items list (one full page, one short page);
- the 8 item mark actions;
- the favicon bytes.

The feed comes from the e2e RSS file pattern that `action-responses.e2e.test.ts` already
uses. Nothing in the stack defines a favicon today, so News may cache none and
`/favicon/{hash}` may answer 404. Before adding the feed, the recorder writes a small PNG
into the Nextcloud web root next to the feed. The feed's channel points at it (or at
`/favicon.ico`). The recorder fails unless the favicon reply is 200 with a non-empty
`image/*` body.

**Contract**: Same layout and README rule as Phase 1. The favicon is stored as `.bin`.

#### 2. News operation tests

**File**: `nodes/NextcloudNews/test/NextcloudNews.operations.test.ts` (new)

**Intent**: Cover every News operation and both pickers through the harness.

**Contract**:
- **Item getAll URL.** Assert the query string in its fixed order
  (`batchSize&offset&type&id&getRead&oldestFirst`), for each scope (feed, folder, starred,
  all).
- **Favicon.**
  - Assert the two requests: GET feeds, then GET `/favicon/{md5}` with
    `encoding:'arraybuffer'`, `Accept:'*/*'` and no Content-Type.
  - Assert the arguments passed to `prepareBinaryData`.
- **Folder rename.** Cover the `null`/`[]` reply fallback.
- **Known bug.** An `it.skip` case with a `TODO(#123)` comment for #123 (`oldestFirst` `nextOffset`).

#### 3. Remove or rewrite News canned-reply tests

**File**: `nodes/NextcloudNews/test/NewsFolder.repository.test.ts`, `NewsFeed.repository.test.ts`, `GenericFunctions.test.ts`, `itemGetAll.test.ts`

**Intent**: Delete NewsFolder getFolders (:25) and createFolder (:54), NewsFeed getFeeds
(:49-64), and GenericFunctions loadFolders/loadFeeds (:119-145, :147-170). The News pickers'
operations tests cover the same functions, which the News Trigger pickers also use. Keep
NewsFolder :40 and :69 and itemGetAll :220-242. They are failure or edge paths (see
*Current State Analysis*).

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build passes: `npm run build`
- D1: No project-module mocks in the News operations tests: `! grep -nE "vi\.(mock|spyOn)\(" nodes/NextcloudNews/test/*.operations.test.ts`
- News reply fixtures recorded in CI: `gh workflow run e2e.yml --ref <branch> -f record_replies=true`, then `gh run download <run> -n reply-fixtures -D test/fixtures/replies`; committed files match the artifact
- Fault check: each injected News fault fails ≥ 1 test (feed delete method; markMultiple URL without `/multiple`; item getAll `type` for folder scope; feed move body key; favicon without `encoding`); results listed in the PR

---

## Phase 3: Files and Files Trigger

### Overview

Record the WebDAV and OCS replies. Cover every Files operation and the picker, plus the
two-poll trigger scenario. Delete or rewrite the Files canned-reply tests.

### Changes Required:

#### 1. Files fixtures

**File**: `test/e2e/record-replies.e2e.test.ts`, `test/fixtures/replies/files/*`

**Intent**: Record:
- the PROPFIND multistatus for a folder with files and subfolders, and for an empty folder;
- the bodies of the PUT, GET (binary), DELETE, MKCOL, COPY and MOVE replies;
- the OCS share list, create, get, update and delete;
- the password-policy validate reply (pass and fail), or its 404 when the app is off. The
  recorder writes which case it saw into the fixture header. `password_policy` ships
  enabled by default, so expect pass/fail. The fail-open 404 case stays covered by
  `validateSharePassword.test.ts`.

A file name with `%` gets its own PROPFIND variant for #119.

**Contract**: XML is kept as text, OCS replies as JSON, the download as `.bin`.

#### 2. Files operation tests

**File**: `nodes/NextcloudFiles/test/NextcloudFiles.operations.test.ts` (new)

**Intent**: Cover every Files operation and the `getFolders` picker through the harness.

**Contract**:
- **WebDAV requests.** Assert `Destination` (absolute, encoded per segment) and `Overwrite`
  for COPY/MOVE. Assert the PROPFIND `Depth: 1`, headers and XML body.
- **Upload.** Assert the PUT body bytes and its Content-Type, taken from the binary
  metadata or else from the extension.
- **Download.** Assert `encoding:'arraybuffer'` and the arguments to `prepareBinaryData`.
- **Share create/update.**
  - Assert the form-urlencoded bodies field by field. Update sends only the selected
    fields, as `'true'`/`'false'` strings.
  - Assert the validate call that comes before them when a password is set.
- **Known bug.** An `it.skip` case with a `TODO(#119)` comment for #119, using the `%` variant.

#### 3. Files Trigger two-poll test

**File**: `nodes/NextcloudFilesTrigger/test/NextcloudFilesTrigger.operations.test.ts` (new)

**Intent**: Run the real `poll()` three times through the harness, sharing one
`staticData`:
1. Seed (returns null).
2. A listing with a change (emits it).
3. The same listing again (must return null).

This proves the snapshot save at `pollDirectory.ts:272`.

**Contract**:
- Assert one PROPFIND per poll.
- Assert the second poll's output items and the third poll's `null`.
- Assert the saved `staticData` snapshot keys after poll 2.

#### 4. Remove or rewrite Files canned-reply tests

**File**: `nodes/NextcloudFiles/test/FilesShare.repository.test.ts`, `FilesFolder.repository.test.ts`, `validateSharePassword.test.ts`

**Intent**: Delete FilesShare deleteShare (:109-124). Keep FilesShare :85-107 (OCS failure
inside HTTP 200) and FilesFolder :88-101 (client error), which are error paths.
`validateSharePassword.test.ts`
keeps its fail-open/fail-closed matrix (lesson: *Password-policy validate*), but each case
now also asserts the validate URL and body.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build passes: `npm run build`
- D1: No project-module mocks in the Files operations tests: `! grep -nE "vi\.(mock|spyOn)\(" nodes/NextcloudFiles*/test/*.operations.test.ts`
- Files reply fixtures recorded in CI: `gh workflow run e2e.yml --ref <branch> -f record_replies=true`, then `gh run download <run> -n reply-fixtures -D test/fixtures/replies`; committed files match the artifact
- Fault check: each injected fault fails ≥ 1 test (file delete DELETE→GET; folder delete DELETE→GET; COPY without `Overwrite`; share update sending unselected fields; trigger not calling `setSnapshot`); results listed in the PR

---

## Phase 4: Calendar

### Overview

Record the CalDAV replies and cover every Calendar operation and the `getCalendars` picker.

### Changes Required:

#### 1. Calendar fixtures

**File**: `test/e2e/record-replies.e2e.test.ts`, `test/fixtures/replies/calendar/*`

**Intent**: Record:
- the calendar-home PROPFIND (for the picker);
- an event ICS (GET);
- the calendar PROPFIND multistatus with calendar-data and the REPORT with a time range;
- the PUT and DELETE replies.

The e2e default calendar holds a welcome event. Add one event in a non-UTC TZID with a
VTIMEZONE block, so that #121 has its real input.

**Contract**: XML and ICS are kept as text.

#### 2. Calendar operation tests

**File**: `nodes/NextcloudCalendar/test/NextcloudCalendar.operations.test.ts` (new)

**Intent**: Cover create, get, getAll (PROPFIND without filters and REPORT with
`after`/`before`), update (GET then PUT of the patched ICS) and delete, plus the picker.
Use 2 items with different calendars and event ids. For update, item 0 uses
`allDay: 'keep'` with a summary change and item 1 uses `allDay: 'timed'` with Start and End.
The ICS rules for every date mode stay in `eventUpdate.test.ts`; the operations test proves
the request sequence and the item index.

**Contract**:
- **Time.** Use fake timers at a fixed instant, so the created event's href, UID and DTSTAMP
  are known.
- **Requests.** Assert the method, URL, `Content-Type`/`Accept`/`Depth` headers and body.
  For the REPORT, assert the time-range body.
- **Refactor safety.** Do not assert `returnFullResponse` or the error message text, so the
  tests survive `refactor-current-apis` Phase 3.
- **Known bug.** An `it.skip` case with a `TODO(#121)` comment for #121 with the TZID event.

#### 3. Calendar canned-reply review

**File**: `nodes/NextcloudCalendar/test/getAll.test.ts`, `nodes/NextcloudCalendar/test/eventUpdate.test.ts`

**Intent**: The `eventGetAll` direct calls in `getAll.test.ts` are superseded by the
operations test. Delete them and keep the pure `buildListEventsRequest` tests.
`eventUpdate.test.ts` stays as it is: it checks patch semantics, not its own reply.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build passes: `npm run build`
- D1: No project-module mocks in the Calendar operations test: `! grep -nE "vi\.(mock|spyOn)\(" nodes/NextcloudCalendar/test/*.operations.test.ts`
- Calendar reply fixtures recorded in CI: `gh workflow run e2e.yml --ref <branch> -f record_replies=true`, then `gh run download <run> -n reply-fixtures -D test/fixtures/replies`; committed files match the artifact
- Fault check: each injected fault fails ≥ 1 test (delete DELETE→GET; create without `Content-Type`; update skipping the GET; getAll REPORT without time-range; picker using `displayname` as value); results listed in the PR

---

## Testing Strategy

### Unit Tests:

- One `<Node>.operations.test.ts` per node and one `harness.test.ts`, all in the existing
  vitest include (`nodes/**/test/**/*.test.ts`).
- Every operation case uses two input items. At least one parameter that affects the URL or
  body differs between the items.

### Integration Tests:

- The recorder is an opt-in e2e test. It does not assert node behaviour; it only captures
  replies. The existing e2e suite keeps proving the nodes against the live server.

### Manual Testing Steps:

1. Inject each phase's listed faults one at a time. Run `npm test` and confirm that a test
   fails. Revert, then record the result in the PR body.
2. Re-record one app's fixtures (CI dispatch) and check that `git diff` shows only volatile values (ids,
   etags, timestamps).

## Performance Considerations

The operation tests are in-process, with no network, so `npm test` should stay well under
a minute. Fixtures are small; the favicon and the download are a few KB at most.

## Migration Notes

The plan's tests are compatible with `refactor-current-apis` Phase 3. If Calendar moves to
a client, only the transport-only keys change, and the tests do not assert them.

## References

- Feature issue: #120
- CI "would the tests notice?" check: `scripts/change_checks.py`
- Calendar date rework on `main`: `context/changes/ics-date-time-correctness-ics-date-duration-value/`
- Known bugs: #118, #119, #121, #122, #123
- Existing raw-reply recorder: `test/e2e/action-responses.e2e.test.ts:38-57`
- Lessons: `context/foundation/lessons.md`, *Password-policy validate*

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Harness, reply recording, and Deck

#### Automated

- [x] 1.1 Unit tests pass: `npm test` — 631ed3b
- [x] 1.2 Lint passes: `npm run lint` — 631ed3b
- [x] 1.3 Safety lint passes: `npm run lint:safety` — 631ed3b
- [x] 1.4 D2: Build passes and the harness is absent from `dist/` — 631ed3b
- [x] 1.5 D3: Harness self-test passes — 631ed3b
- [x] 1.6 D1: No project-module mocks in the Deck operations test — 631ed3b
- [x] 1.7 Deck reply fixtures recorded in CI — 631ed3b
- [x] 1.8 Fault check: each injected Deck fault fails ≥ 1 test — 631ed3b

#### Manual

- [ ] 1.9 Kacper agrees the Deck pattern is the template for new apps

### Phase 2: News

#### Automated

- [x] 2.1 Unit tests pass: `npm test` — b1de2b3
- [x] 2.2 Lint passes: `npm run lint` — b1de2b3
- [x] 2.3 Safety lint passes: `npm run lint:safety` — b1de2b3
- [x] 2.4 Build passes: `npm run build` — b1de2b3
- [x] 2.5 D1: No project-module mocks in the News operations test — b1de2b3
- [x] 2.6 News reply fixtures recorded in CI — b1de2b3
- [x] 2.7 Fault check: each injected News fault fails ≥ 1 test — b1de2b3

### Phase 3: Files and Files Trigger

#### Automated

- [x] 3.1 Unit tests pass: `npm test` — 23614a0
- [x] 3.2 Lint passes: `npm run lint` — 23614a0
- [x] 3.3 Safety lint passes: `npm run lint:safety` — 23614a0
- [x] 3.4 Build passes: `npm run build` — 23614a0
- [x] 3.5 D1: No project-module mocks in the Files operations tests — 23614a0
- [x] 3.6 Files reply fixtures recorded in CI — 23614a0
- [x] 3.7 Fault check: each injected Files fault fails ≥ 1 test — 23614a0

### Phase 4: Calendar

#### Automated

- [x] 4.1 Unit tests pass: `npm test` — 7b02bd7
- [x] 4.2 Lint passes: `npm run lint` — 7b02bd7
- [x] 4.3 Safety lint passes: `npm run lint:safety` — 7b02bd7
- [x] 4.4 Build passes: `npm run build` — 7b02bd7
- [x] 4.5 D1: No project-module mocks in the Calendar operations test — 7b02bd7
- [x] 4.6 Calendar reply fixtures recorded in CI — 7b02bd7
- [x] 4.7 Fault check: each injected Calendar fault fails ≥ 1 test — 7b02bd7
