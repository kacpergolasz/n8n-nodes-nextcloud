<!-- TECH-REVIEW-REPORT -->
# Technical Review: ICS date/duration value class

- **Plan**: `context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md`
- **Scope**: Phase 3 of 3 (IcsDuration and DURATION-only events). Diff: `ics-date-time-correctness-ics-date-duration-value/p2-review...ics-date-time-correctness-ics-date-duration-value/p3-review` (PRs #155 and #156, plan review fixes included)
- **Date**: 2026-12-29
- **Verdict**: APPROVED (after fixes)
- **Findings**: 0 critical, 2 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | WARNING (F1 fixed) |
| Tests | WARNING (F2 fixed) |
| Correctness | PASS (F3 fixed) |
| Conventions | PASS (F4 fixed) |

## Change checks

The `change-checks` job ran and passed on #155 and #156. Neither has a `LOOK` line.

## How it was checked

- Three independent passes: security, tests, correctness and conventions.
- Phase 2 and Phase 3 code on the same 233,280 combinations of event and patch, before the fixes. Events
  with DTEND, and patches that set End, gave identical output and errors. The DURATION-only results had no
  other rule violations than F1 and F3.
- 71 mutations of the new code, before the fixes: 40 caught, 5 with no visible effect, 26 real gaps (F2).
  After the fixes, 19 mutations covering F1 to F3 were run again and all were caught.
- The new tests against the code before the fixes: 4 fail, covering F1 and F3. The others lock behaviour
  that was already right.

## Findings

### F1 — A huge stored DURATION writes a malformed DTEND

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Security
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDuration.ts:109 (`return value.addDays(sign * (wholeDays + extraDays));`)
- **Detail**: Input: the DURATION of a stored event, which its author or the server controls. Path:
  `patchEventCalendar` with All Day on → `addTo` → `addDays`, which did not check the year. Result: for
  `PT160000000H`, `DTEND;VALUE=DATE:202790126` (nine digits) was written and DURATION removed, so the
  original length was lost. Other huge values were stopped only by the string comparison in
  `resolveEventRange`, with an error that blamed End. Only that one event is affected.
- **Fix**: `addDays` rejects a result outside the years 0000 to 9999.
- **Decision**: FIXED (65dada8), with tests that try these values. Nothing is written.

### F2 — Common DURATION values and patch combinations have no test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDuration.ts:94, :108, :136, nodes/NextcloudCalendar/ics/patchEvent.ts:210, :218, :225, :229
- **Detail**: The code was right, but these mistakes would have passed every test: ignoring minutes, so every
  `PT30M` event is refused; computing the end from the old Start when Start and All Day change together;
  accepting a zero DURATION for all-day; not converting an event that is already all-day; wrong rounding
  from 24 hours up; a parser that accepts text around the value.
- **Fix**: Add those cases, plus stored TZID, stored DTEND next to DURATION, missing DTSTART, and the same
  patch twice (profile Q2).
- **Decision**: FIXED (65dada8)

### F3 — A blank DTEND stays next to the kept DURATION

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts:210 (`if (!hasEnd && curDuration) {`)
- **Detail**: An event stored with an empty `DTEND:` and a DURATION takes the new path, and Update wrote both
  back. The stored event was already invalid, and no length was lost. Phase 2 refused this patch.
- **Fix**: Remove the blank DTEND when DURATION is kept.
- **Decision**: FIXED (65dada8)

### F4 — The comment about daylight saving time is on the wrong branch

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Conventions
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts:226 (`// Wall-clock arithmetic: time-of-day parts of DURATION are added to DTSTART digits.`)
- **Detail**: Start is always a DATE there, so no time of day is added and the described error cannot happen.
  It would send whoever works on #60 or #121 to the wrong place. The plan review skipped this as harmless (its F4).
- **Fix**: Describe the rounding there, and move the limit to `IcsDuration.addTo`, where it applies.
- **Decision**: FIXED (65dada8)

### F5 — Error messages repeat the stored DURATION without a length limit

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Security
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDuration.ts:53 (`` throw new Error(`Invalid DURATION value: ${value}`); ``)
- **Detail**: A very long malformed value gives a very long error. It holds only that value, no credentials.
- **Fix**: Shorten the value in the message.
- **Decision**: SKIPPED. No harmful result was found, and unreadable DTSTART and DTEND values are already shown the same way.

### F6 — Part of IcsDuration is used only by tests

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Conventions
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDuration.ts:65 (`toIcsValue(): string {`), :114 (`const baseMs = value.wallClockAsUtcMs();`)
- **Detail**: Update calls `addTo` only with a DATE and never formats a duration.
- **Fix**: Remove `toIcsValue` and the date-time branch of `addTo`.
- **Decision**: SKIPPED. The approved plan names both as part of the class.

### F7 — An event that runs past midnight becomes one all-day date

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts:229 (`const range = resolveEventRange(newStart, duration.addTo(newStart));`)
- **Detail**: 23:00 with `PT2H` becomes an all-day event on the first day only. The plan review says, under
  its F3, that the result covers every day the event touched; that is not true for this case.
- **Fix**: Compute the end from the stored time of day before converting.
- **Decision**: SKIPPED. The plan defines the end as Start + DURATION on the date, and the same event stored
  with DTEND gives the same result.
