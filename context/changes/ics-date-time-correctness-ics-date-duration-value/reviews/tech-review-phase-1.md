<!-- TECH-REVIEW-REPORT -->
# Technical Review: ICS date/duration value class

- **Plan**: `context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md`
- **Scope**: Phase 1 of 3 (IcsDateValue and event range). Diff: `ics-date-time-correctness-ics-date-duration-value/plan...ics-date-time-correctness-ics-date-duration-value/p1-review` (PRs #146 and #147, plan review fixes included)
- **Date**: 2026-12-29
- **Verdict**: APPROVED (after fixes)
- **Findings**: 0 critical, 2 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | PASS (F3, F4 fixed) |
| Correctness | WARNING (F1 fixed here, F2 fixed in phase 2 review) |
| Conventions | PASS |

## Change checks

The `change-checks` job ran and passed on #146 and #147. Both `LOOK` lines concern the same file:

- **#146: `ics.characterization.test.ts` also passes on the old code.** Correct for this file. It locks the
  output of the existing callers before Phase 2 moves them, so it must pass on the old code. The new
  classes are tested by `ics.values.test.ts`, which cannot pass without them.
- **#147: every changed test also passes on the old code.** Correct for the plan review's fix, which
  added three more characterization cases and a doc comment, with no runtime change. The fix for F1
  below does change runtime code, and its unit tests fail on the previous version (3 failures).

## How it was checked

- Three independent passes: security, tests, correctness and conventions.
- Old helpers against `IcsDateValue` on the same inputs: 23 inputs and 9 stored values in 4 modes.
  `fromInput` matched everywhere. `withMode` differed only on F1. After the fix there is no difference.
- 24 one-line mutations of the new code against its unit tests (source of F3).

## Findings

### F1 — An impossible stored UTC value is shifted to another date

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:197 (`const instant = new Date(this.wallClockAsUtcMs());`)
- **Detail**: The existing Update code rejects a stored `…Z` value that is not a real instant.
  `withMode` rolled it over with `Date.UTC`: `20261301T100000Z` with timezone `Europe/Berlin` became
  `20270101T110000`. With no timezone it kept the invalid value. Phase 1 has no caller, but from
  Phase 2 on, Update would write a wrong date to the calendar instead of failing. The leap second
  `235960Z`, which RFC 5545 allows, is also rejected again, as it is today.
- **Fix**: Send UTC values through `fromInput`, which has the same check and messages as the existing code.
- **Decision**: FIXED. Unit tests for month 13, second 60 and hour 25, with and without a TZID, plus a
  characterization case that Phase 2 must keep.

### F2 — `withMode` keeps a stored TZID that the existing code drops

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:185, :194 (`return this;`)
- **Detail**: With no target TZID, the existing code writes no TZID, for example when only DTEND has
  one. `withMode` keeps it, and the unit test "floating with TZID Y → timed without TZID keeps TZID Y"
  locks that in.
- **Fix**: Drop the TZID when the target mode has none, and turn the test around.
- **Decision**: SKIPPED here. Already fixed, with tests, by the Phase 2 review (`fix: review fixes (p2)`,
  PR #151). Phase 1 has no caller, and a second fix here would only conflict with that one.

### F3 — Small bugs that no unit test would catch

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:224 (`this.digits === other.digits`), :251, :15-45, :78-99
- **Detail**: The unit tests still passed with the digits comparison removed from `equals`, with
  seconds forced to 0, and without trimming, TZID name case, fractional floating input, `+0200`
  offsets or compact all-day input. The code itself is right in all of these.
- **Fix**: Add cases for them (profile Q2).
- **Decision**: FIXED in `ics.values.test.ts`.

### F4 — One characterization test repeats another

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudCalendar/test/ics.characterization.test.ts:435
- **Detail**: "bumps same-day all-day DTEND to the exclusive next day" had the same input and snapshot
  as "floating with TZID Y → all-day uses date digits". Entering the same Start and End date on an
  all-day event had no characterization case.
- **Fix**: Use that input instead.
- **Decision**: FIXED. The timed → all-day case stays covered by the other test.

### F5 — A timezone value can add lines to the ICS

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Security
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:114 (`return new IcsDateValue('floating', floatingDigits(trimmed, trimmed), tzid);`)
- **Detail**: With floating dates, the timezone is only trimmed. A value with line breaks, passed
  through `toProperty` and `serializeIcs`, gives an extra property such as a forged `ATTENDEE`. This
  phase has no caller for it. The same hole is in the existing `patchEvent.ts` on `main`, reachable
  from Update Fields → Timezone, so merging Phase 1 alone neither opens nor closes it.
- **Fix**: Validate the timezone and reject control characters in ICS parameters.
- **Decision**: SKIPPED here. Already fixed in Phase 2 (`fix: reject invalid timezones and ICS param
  control chars (p2)`, PR #150), with tests that try the attack (`ics.parameterSafety.test.ts`).
