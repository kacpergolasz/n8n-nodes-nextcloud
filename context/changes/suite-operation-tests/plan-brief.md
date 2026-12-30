# Operation Tests Through `execute` — Plan Brief

> Full plan: `context/changes/suite-operation-tests/plan.md`
> Feature issue: #120

## What & Why

Most operations have no unit test of a successful run. In the 2026-12-23 audit, the tests
caught 28 of 56 hand-made faults, but only 1 of 16 in `resources/` and 4 of 12 in
`repositories/`. Calendar Delete and Files Delete could send `GET` with every test passing.
This change runs each operation through the node's real `execute` (or `poll`), with only
`httpRequestWithAuthentication` faked. The tests assert the request sent and the output
built, over two input items, against replies recorded from a real Nextcloud.

## Starting Point

- The `*.execute.test.ts` files test only unsupported-operation dispatch.
- Repository tests fake the client one layer above HTTP, so they never see the method, URL
  or headers that go out.
- Some tests assert only their own mock.
- The Files Trigger test mocks the listing, never calls `poll()`, and never runs two polls
  in a row.
- The e2e Docker stack (Nextcloud 35.0.4) already records raw replies for some News and
  OCS actions.

## Desired End State

- Every Calendar, Deck, Files and News operation, and each picker, has a test through
  `execute`. Each test checks method, URL, headers, body, output and `pairedItem` for 2 items.
- The Files Trigger is tested over three real polls: seed, change, no change.
- Replies are committed raw fixtures recorded from the e2e Nextcloud, with a re-record
  command.
- A hand-made fault in any method, URL, header, body or item index fails a test. Each phase
  proves this with a listed fault set.

## Key Decisions Made

**Complexity: MEDIUM.** The change is test-only and follows one pattern, but the surface is
large: 5 nodes, about 50 operations, 4 transport shapes. It also overlaps 5 known bugs and a
pending Calendar refactor. 8 decisions were examined; Q1 and Q2 are answered by Kacper. The plan was re-run on 2026-12-30, rebased on `main` @ 268efb9.

| Decision | Choice | Why (1 sentence) | Source |
|---|---|---|---|
| Design pattern | `none`: tests plus one shared fake n8n context; production code is untouched | The client/repository layers being tested already exist. A pattern for test setup would only add structure. Checked by D1–D3 (no project-module mocks, helper never built, helper fails on stray requests) | Plan |
| Reply source | Record from the e2e Docker Nextcloud and commit raw bodies (decided — PR thread Q1); recorded in the CI `E2E` workflow, returned as an artifact | Only a real server can reveal a wrong assumption about the API; the stack and a `raw()` recorder already exist | Plan |
| Known bugs hit by the new tests (#118, #119, #121, #122, #123) | Write the correct expectation as `it.skip` with the issue number, plus a `// TODO(#<issue>): unskip …` comment (decided — PR thread Q2) | The suite stays green and the skipped count shows on every run; the phase PR comments on each bug issue so the fixer finds the test | Plan |
| Fix those bugs here? | No; each already has its own issue | Profile S2: out-of-slice work is a named follow-up (PR thread Q3, resolved) | Profile |
| Fault check tooling | A scripted fault list per phase, no Stryker | Profile Q8/S3: no new dependency (PR thread Q4, resolved) | Profile |
| What is faked | Only `httpRequestWithAuthentication`, plus n8n's binary helpers as recorders; no project module is mocked | This keeps the full production path (profile Q1) | Issue / Plan |
| Request assertions | Exact method/url/headers/body; transport keys ignored except binary `encoding` | Survives `refactor-current-apis` Phase 3 (Calendar to client) | Plan |
| Calendar after the `main` date rework | Operations test proves the request sequence and item index (incl. `allDay` `keep`/`timed`); `eventUpdate.test.ts` keeps the ICS patch rules | Avoids duplicating 300 lines of date-mode tests that already check the PUT body | Plan |
| Harness strictness | Extra requests, unused replies and parameters read at an unknown index all fail | Catches missing calls and wrong item indexes, the audit's blind spots | Plan |

## Scope

**In scope:**
- A shared harness in `nodes/shared/test/` (never built).
- An opt-in reply recorder in `test/e2e/` and the fixtures in `test/fixtures/replies/`.
- Operation tests for Deck, News, Files and Calendar, plus the Files Trigger two-poll test.
- Deleting or rewriting the canned-reply-only tests.

**Out of scope:**
- Production code fixes.
- The News Trigger.
- A per-operation error-path matrix.
- A mutation-testing tool.
- The Calendar client refactor.
- Changes to pin-data.

## Architecture / Approach

`runExecute(node, {items, replies})` builds a fake `IExecuteFunctions`. Its
`getNodeParameter` is per item and strict, it unwraps `extractValue`, and it returns the
default for `authentication`. It also supplies basic credentials (`admin` to match the
recorded hrefs), a queue-driven `httpRequestWithAuthentication`, and recording binary
helpers. The test calls the real `node.execute()` and gets back `{output, requests,
binaryCalls}`. `runPoll` and `runListSearch` work the same way.

Fixtures live at `test/fixtures/replies/<app>/<op>.<ext>`. They are written by
`RECORD_REPLIES=1 npm run test:e2e -- record-replies` against `nextcloud:35.0.4-apache`. The
agent host has no Docker, so this runs in the `E2E` workflow (`record_replies` dispatch input)
and the files come back as the `reply-fixtures` artifact.

## Phases at a Glance

| Phase | What it delivers | Key risk |
|---|---|---|
| 1. Harness + Deck | Harness and its self-test, recorder, Deck fixtures, all Deck ops and pickers; Deck canned tests removed | Harness contract settles the template for every later phase |
| 2. News | News fixtures (incl. favicon bytes), all News ops and pickers | Recording items needs a reachable RSS feed inside the stack |
| 3. Files + Trigger | WebDAV/OCS fixtures, all Files ops, picker, three-poll trigger test | Password-policy app state on the e2e server decides which validate reply exists |
| 4. Calendar | CalDAV fixtures incl. a TZID event, all Calendar ops and picker | `Date.now()`-based ids and DTSTAMP need fake timers |

**Prerequisites:** the `E2E` workflow (Docker) for recording. #117 is fixed and CI on `main` is green.
**Estimated effort:** 4 sessions, one per phase.

## Open Risks & Assumptions

- **Recording happens in CI.** `workflow_dispatch` on a branch runs that branch's workflow
  file. If the new input is rejected before it reaches `main`, the fallback is a
  `record-replies` PR label checked by the same job.
- **#122 has no output shape yet.** The empty-list shape is decided in #54, so its skipped
  Deck cases only assert "does not fail".
- **Skipped tests do not announce a fix.** When a bug is fixed, its `it.skip` keeps
  skipping until someone removes it. The TODO tag and the comment on the issue are the reminder.
- **The fault lists are hand-picked.** Like the audit's, they show the pattern but do not
  measure a rate.
- **Phase 3 may conflict with the #119 fix.** If that fix lands first, its case is
  written as a plain `it` with no TODO.
- **Calendar URLs must stay on the credential's origin** (new on `main`). Harness calendar
  URLs use the harness `baseUrl`, or the node rejects them before any request.
- **Phase 4 may conflict with the Calendar refactor.** If `refactor-current-apis` Phase 3
  lands first, Calendar's transport shape is re-checked, but not its assertions.

## Success Criteria (Summary)

- Re-running the audit's kind of fault injection, faults in `resources/` and
  `repositories/` now fail tests.
- A new app's tests can copy one `<Node>.operations.test.ts` and one fixture folder.
