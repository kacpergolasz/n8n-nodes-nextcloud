<!-- TECH-REVIEW-REPORT -->
# Technical Review: ICS date/duration value class

- **Plan**: `context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md`
- **Scope**: Phase 2 of 3 (Migrate Calendar callers). Diff: `ics-date-time-correctness-ics-date-duration-value/p1-review...ics-date-time-correctness-ics-date-duration-value/p2-review` (PRs #150 and #151, plan review fixes included)
- **Date**: 2026-12-29
- **Verdict**: APPROVED (after fixes)
- **Findings**: 0 critical, 4 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | WARNING (F3, F4 fixed) |
| Tests | PASS (F6 fixed) |
| Correctness | WARNING (F1, F2, F5 fixed) |
| Conventions | PASS |

## Change checks

The `change-checks` job ran and passed on #150 and #151. #151 has no `LOOK` line. #150 has one:

- **`GenericFunctions.test.ts` and `ics.values.test.ts` also pass on the old code.** Correct for both.
  The first only loses the case for `icsDateOrDateTimeToIso`, a removed export. The second gains that
  same case, moved onto `toGetOutput`, which Phase 1 already had. The new behaviour of that commit
  (timezone and control character checks) is tested in `ics.parameterSafety.test.ts`.

## How it was checked

- Three independent passes: security, tests, correctness and conventions.
- Old and new code on the same 472,874 event and patch pairs, before the fixes. Get, Create, the date
  filter and the CalDAV stamp did not differ. Update differed on F1, on F5 and on timezones typed by the
  user that are not IANA names, which are now rejected on purpose.
- 25 mutations of the new code: 21 caught, 4 not (F6 covers three; the fourth has no visible effect).
- The cases of the deleted `ics.dates.test.ts` are all covered in `ics.values.test.ts`.
- The new tests against the code before the fixes: 10 fail, covering F1 to F5.

## Findings

### F1 — Events with an Outlook or quoted timezone can no longer be moved

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:123, :221 (`validateTzid(tzid);`)
- **Detail**: The check added in this phase also ran on the TZID already stored in the event. With
  `TZID=W. Europe Standard Time`, `/mozilla.org/…/Europe/Berlin` or `"Europe/Berlin"`, changing End to a
  time without an offset worked before and now failed, naming a timezone the user never typed.
- **Fix**: Check the timezone from Update Fields in `patchEvent.ts`. A stored TZID is kept as it is, and
  Intl is asked only when an instant has to be converted.
  - Strength: restores the old result and still rejects typing mistakes.
  - Tradeoff: `fromInput` and `withMode` no longer reject an unknown timezone for values without an
    offset; two unit expectations changed. Line breaks are still stopped in `serialize.ts`.
  - Confidence: HIGH — tested for all three names.
  - Blind spot: times with `Z` or an offset still fail on such events, as they did before.
- **Decision**: FIXED (17c2d3d)

### F2 — A tab in any stored parameter blocks every update of the event

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/serialize.ts:34 (`if (code < 0x20 || code === 0x7f) return true;`)
- **Detail**: The check covers the whole stored event, and RFC 5545 allows a tab in parameter values. An
  attendee named `"Doe<TAB>Jane"` made even a Summary update fail. It worked before this phase.
- **Fix**: Allow the tab. Line breaks and the other control characters stay rejected.
- **Decision**: FIXED (17c2d3d)

### F3 — A timezone such as `+02:00` corrupts the event dates

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Security
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:31 (`new Intl.DateTimeFormat('en-US', { timeZone: tzid });`)
- **Detail**: Input: Update Fields → Timezone. Path: `patchEventCalendar` → `validateTzid` (Intl accepts
  offsets) → `serializeIcs` → PUT. Result: `DTSTART;TZID=+02:00:20260511T100000`, which reads back as TZID
  `+02` and value `00:20260511T100000`. Older than this phase, but the new check was meant to stop it. It
  cannot add a line or a property.
- **Fix**: Reject values that start with `+` or `-`; they are not IANA names.
- **Decision**: FIXED (17c2d3d), with tests that try offsets, `:` and `;`.

### F4 — A malformed calendar reply can freeze n8n

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Security
- **Location**: nodes/NextcloudCalendar/GenericFunctions.ts:357 (`ics.match(/^DTSTART(?:;[^:]*)?:([^\r\n]+)/im)`)
- **Detail**: Input: event data from the server. Path: Get Many with a date filter →
  `parseDtStartFromIcs`. Result: with many `DTSTART;` lines and no colon, the pattern rescans the rest from
  every line. 720 KB blocked the process for 36 seconds. Older than this phase.
- **Fix**: Keep the parameter part on one line. The caller already unfolds the text.
- **Decision**: FIXED (17c2d3d). The test runs that same input with a 2 second limit.

### F5 — Turning All Day off can be reported as done without changing the event

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts:227, :231 (`!curStartValue.equals(range.start)`)
- **Detail**: For an event already stored wrongly as `DTSTART;VALUE=DATE:20260701T100000`, setting the same
  time with All Day off left `VALUE=DATE` in place. The code before this phase repaired it.
- **Fix**: Compare the all-day state too, in one helper (`isSameDateProp`).
- **Decision**: FIXED (17c2d3d). Small, and the phase promises unchanged output.

### F6 — Small mistakes that no test would catch

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudCalendar/test/ics.parameterSafety.test.ts:57, nodes/NextcloudCalendar/GenericFunctions.ts:364
- **Detail**: Only CR LF and NUL were tried as control characters. Nothing checked that an event with a
  missing or unreadable DTSTART gives no time, which is how Get Many skips it when filtering.
- **Fix**: Add those cases (profile Q2).
- **Decision**: FIXED (17c2d3d)
