<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Operation Tests Through `execute` — Phase 4 (Calendar)

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 4 of 4 (`suite-operation-tests/p3-review...suite-operation-tests/p4`)
- **Date**: 2026-12-30
- **Verdict**: NEEDS ATTENTION (both warnings fixed on the review branch)
- **Findings**: 0 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Architecture | PASS |
| Success Criteria | PASS |

## Checks

The drift check was done in the review session itself, with no sub-agent.

- Planned changes: fixtures, operation tests and the `getAll.test.ts` cleanup are all there. No production code changed. D1 is met. The plan names no design pattern.
- `npm ci`, `npm test` (726 passed, 8 skipped before the fixes), `npm run lint` (0 errors, 5 warnings in `NextcloudNewsTrigger`), `npm run lint:safety`, `npm run build`: pass. No `shared/test` path in `dist/`.
- 4.6: recorder run 52779906028 ran on `674597c` and succeeded; its `calendar/` artifact matches the committed fixtures (`diff -r` clean).
- 4.7: the five planned faults were injected again; each failed at least one test.
- #121 skipped case: unskipped, it fails today with `[]` instead of the TZID event. The bug issue has the comment naming the test.

## Findings

### F1 — Get Many date filter and Limit are no longer checked

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudCalendar/test/NextcloudCalendar.operations.test.ts (get many)
- **Detail**: The plan deletes the `eventGetAll` calls in `getAll.test.ts` as "superseded by the operations test". They were not: the deleted case checked that After/Before drop events by DTSTART. The new test uses a 1970–2031 window that drops nothing. With the filter removed (`if (false)`), or its bound made exclusive, all Calendar tests passed; the deleted case failed on the first of these. Limit (`slice(0, limit)` removed) was not caught either.
- **Fix**: Add a Get Many case with windows that keep and drop the recorded welcome event, and one with `returnAll: false`.
- **Decision**: FIXED — new case `keeps only events starting inside After/Before and applies Limit`; all three faults now fail it.

### F2 — Re-recording the fixtures breaks the Get Many test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudCalendar/test/NextcloudCalendar.operations.test.ts (`expectedWelcomeOutput`)
- **Detail**: The welcome event's start and end depend on the recording day, but were hard-coded as `2027-01-06T10:00:00Z` / `11:00:00Z`. The plan says volatile values stay as recorded and a re-record changes only them. Moving the fixture's DTSTART/DTEND by one day failed the test.
- **Fix**: Read DTSTART and DTEND from the fixture, as the test already does for DTSTAMP.
- **Decision**: FIXED — the same one-day shift now passes.

### F3 — Picker expectation repeats the production parser

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudCalendar/test/NextcloudCalendar.operations.test.ts (`recordedCalendars`)
- **Detail**: `recordedCalendars` rebuilds the expected picker rows with the same regex and segment rule as `parseCalendarsFromXml`, so a wrong rule copied into both would pass.
- **Fix**: List the expected names literally and take only the hrefs from the fixture.
- **Decision**: SKIPPED — the helper is a separate copy, so a fault in the node still fails the test (the `displayname` fault was caught); no rule asks for more.
