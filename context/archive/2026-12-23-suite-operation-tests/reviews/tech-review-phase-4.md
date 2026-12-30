<!-- TECH-REVIEW-REPORT -->
# Technical Review: Operation Tests Through `execute` — Phase 4 (Calendar)

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 4 of 4 (`suite-operation-tests/p3-review...suite-operation-tests/p4-review`)
- **Date**: 2026-12-30
- **Verdict**: NEEDS ATTENTION (all warnings fixed on the review branch)
- **Findings**: 0 critical, 6 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | WARNING |
| Correctness | PASS |
| Conventions | PASS |

## Change checks

- Phase PR #185: `OK`. Review PR #186: `LOOK`, one line.
- `LOOK` `NextcloudCalendar.operations.test.ts` `RegExp()` with a `property` argument (ReDoS): false positive. `property` is typed `'DTSTAMP' | 'DTSTART' | 'DTEND'`, the callers pass those literals, the pattern has no nested or unbounded quantifiers, and it runs on a committed fixture.

## How this was checked

Three sub-agents (security, tests, correctness and conventions). The tests reviewer injected faults in a copy of the project; the faults that survived are the findings below. After the fixes, 15 faults were injected again (F1–F9) and each failed a test. Calendar tests also pass with `TZ=Pacific/Kiritimati` and `TZ=America/Adak` (before the fixes).

No production code changed in this phase, so the findings are missing coverage, not wrong behaviour. Paths below are under `nodes/NextcloudCalendar/`.

## Findings

### F1 — A refused write on Update is not tested

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: resources/event/update.ts:124
- **Detail**: Only the GET was refused. Swallowing the PUT error (`.catch(() => {})`) reported `updated: true` and no test failed.
- **Fix**: Add a case where the GET succeeds and the PUT is refused.
- **Decision**: FIXED — `update fails when the PUT is refused after a successful GET`.

### F2 — continueOnFail with several items is not tested

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: NextcloudCalendar.node.ts:161
- **Detail**: Changing `continue` to `break`, or pairing every error with item 0, failed no test.
- **Fix**: One run with items ok, refused, ok.
- **Decision**: FIXED — `continueOnFail keeps going after a refused item and pairs the error with it`.

### F3 — Return All and Limit are barely checked

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: resources/event/getAll.ts:98
- **Detail**: No reply held more than two events. `slice(0, 1)`, always slicing, and limiting before the date filter all survived.
- **Fix**: A reply with 12 events; Return All, Limit 3, and Limit after a filter.
- **Decision**: FIXED — `event get many applies Return All, Limit after the filter, one-sided and Date bounds`.

### F4 — After alone and Before alone are not tested

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: resources/event/getAll.ts:74
- **Detail**: Every filtered case set both bounds, so `||` changed to `&&` survived.
- **Fix**: Add one After-only and one Before-only item.
- **Decision**: FIXED — same test as F3.

### F5 — Date objects no longer reach Get Many in any test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: resources/event/getAll.ts:72
- **Detail**: The case deleted from `getAll.test.ts` passed `Date` objects for After/Before. Its replacements pass strings, so ignoring non-string values survived; the deleted case caught it.
- **Fix**: One Get Many item with `Date` bounds.
- **Decision**: FIXED — same test as F3.

### F6 — The 404 message is not tested

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: NextcloudCalendar.node.ts:151
- **Detail**: Only 403 went through `execute`; removing the 404 branch survived.
- **Fix**: A case with a 404 reply.
- **Decision**: FIXED — `a 404 is reported as Event not found`.

### F7 — An empty reply to Get is not tested

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: resources/event/get.ts:24
- **Detail**: Accepting an empty body as a successful event survived.
- **Fix**: A case with reply `''`.
- **Decision**: FIXED — `get fails on an empty reply` (profile Q7, Q2).

### F8 — Event ID encoding is not tested

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: GenericFunctions.ts:327
- **Detail**: All ids in the tests were URL-safe; removing `encodeURIComponent` survived.
- **Fix**: A delete with `../a b#c?d`, asserting the URL.
- **Decision**: FIXED — `event delete encodes the event id into a single path segment` (profile Q2).

### F9 — Password scrubbing and two update fields are not tested through the node

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: NextcloudCalendar.node.ts:149, listSearch/getCalendars.ts:23, resources/event/update.ts:57
- **Detail**: Using the raw error message in the node or the picker, or dropping the description or location patch, failed no test.
- **Fix**: Error replies containing the app password; an update of description and location.
- **Decision**: FIXED — three cases (profile X2, Q2).

### F10 — The recorder's `/e2e-` cleanup clause matches no test events

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: test/e2e/record-replies.e2e.test.ts:574
- **Detail**: Events made by the node are named `<timestamp>-<index>.ics`, so on a kept stack (`E2E_KEEP=1`) a leftover can be recorded into `events.list.xml`. The operations test would then fail on the new fixtures. CI records on a fresh stack; the committed fixtures are not affected.
- **Fix**: After cleanup, fail unless only the welcome event remains.
- **Decision**: SKIPPED — local kept stacks only, and a bad recording shows up as a failing test.
