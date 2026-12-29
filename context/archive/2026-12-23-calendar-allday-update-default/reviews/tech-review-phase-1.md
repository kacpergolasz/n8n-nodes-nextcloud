<!-- TECH-REVIEW-REPORT -->
# Technical Review: Calendar Update Fields All Day Default

- **Plan**: context/changes/calendar-allday-update-default/plan.md
- **Scope**: Phase 1 of 1 (`git diff calendar-allday-update-default/plan...calendar-allday-update-default/p1-review`, PRs #152 and #153, plan review fixes included)
- **Date**: 2026-12-29
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 4 warnings, 2 observations

F1 and F2 come from this change. F3 and F4 were there before it. F1, F2 and F3 are fixed, F4 is deferred; nothing is pending. The verdicts describe the code as the review found it.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | WARNING (F3, older than this change, fixed) |
| Tests | WARNING (F2, fixed) |
| Correctness | WARNING (F1, fixed; F4, deferred) |
| Conventions | PASS |

## Change checks

The stack was rebased onto `main` (0c534e1) first, because the `change-checks` job was added there. Before the fixes below, the job reported **OK** on #152 (b168aa7..07fd610) and on #153 (07fd610..0cd47f0): no STOP and no LOOK lines.

## Findings

### F1 — Expression values that used to work for All Day are rejected

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/resources/event/update.ts:24
- **Quoted**: `if (raw === 'allDay' || raw === true) {`
- **Detail**: The old `parseRequiredBoolean` also accepted `'true'`, `'1'`, `1`, `'false'`, `'0'` and `0`. The new parser took only real booleans, so a workflow that fills All Day from an expression returning a string or a number (form, sheet, CSV) would start to fail. Profile A8: existing behaviour keeps working.
- **Fix**: Map the old string and number forms too; test each one; say so in the CHANGELOG.
- **Decision**: FIXED (ed332cf). The six new cases fail on the previous parser. This is wider than the plan's parser contract, which lists only the booleans.

### F2 — No test reads the default the UI declares

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudCalendar/resources/event/index.ts:126
- **Quoted**: `default: 'keep',`
- **Detail**: The bug in #61 was the UI default, but every test passed a literal value to the parser. With the old `index.ts` (boolean, default `false`) put back, the whole suite stayed green. A typo in an option value also went unnoticed.
- **Fix**: Take the default and the option values from `eventDescription`, run them through `eventUpdate` and check the PUT body.
- **Decision**: FIXED (ed332cf). Both new tests fail with the old `index.ts`.

### F3 — Two older input-handling weaknesses in the Calendar node

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Security
- **Location**: nodes/NextcloudCalendar/GenericFunctions.ts (`resolveCalendarUrl`, `resolveCalendarPath`); nodes/NextcloudCalendar/ics/patchEvent.ts (`buildDtProp`)
- **Detail**: Both are older than this change and need an outsider to control a node parameter, for example through an expression.
  - **Calendar**: a full URL was used as it is, without comparing its host with the credential's, so the request and its credentials went to that host. All five operations were affected.
  - **Timezone** (Update): the value was written into the event as a bare parameter. With floating Start and End it was not validated, so a line break could add lines to the event.
- **Fix**: Require the origin of the credential's Base URL. Reject control characters, quotes, colons, semicolons and commas in Timezone. Other names, such as `W. Europe Standard Time`, still work.
- **Decision**: FIXED (43ec6bc), at Kacper's choice (option 3 in the PR thread), although it goes beyond the plan. The attack tests fail on the previous code. A full URL that differs from the Base URL in protocol, host or port is now an error; this is in the CHANGELOG.

### F4 — Switching a multi-day timed event to All Day drops its last day

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts
- **Quoted**: `if (nextAllDay && newEnd.value === newStart.value) {`
- **Detail**: The exclusive end date gets its extra day only when both dates are equal. Reproduced: 11 May 10:00 to 12 May 11:00 becomes 11 May only, reported as `updated: true`. The old boolean `true` did the same.
- **Fix**: Add one day whenever the stored end time is after midnight and End is not supplied.
- **Decision**: DEFERRED to #158 (S2: the plan leaves the patcher alone).

### F5 — Guard text still describes the old switch

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Conventions
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts
- **Quoted**: `'Provide Start and End under Update Fields as timed values, or leave All Day on.'`
- **Detail**: The matching choice is now called Keep Current.
- **Fix**: Reword the last part.
- **Decision**: SKIPPED. The plan keeps the guard and its text, and the message is still understandable.

### F6 — Failed requests are not tested through `eventUpdate`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudCalendar/test/eventUpdate.test.ts
- **Detail**: No case for a refused GET or PUT, or for a reply that is not ICS. This change does not touch those paths.
- **Fix**: None here.
- **Decision**: SKIPPED. An observation about paths this change does not touch. #120 adds execute-level tests, but for successful runs only.

## Not verified

How the n8n editor shows a stored boolean is still manual step 1.7. The installed `n8n-workflow` 2.35.0 keeps a stored boolean unchanged and reports no parameter issue for it; `n8n-core` and the editor are not installed here.
