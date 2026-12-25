<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: ICS date/duration value class

- **Plan**: `context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md`
- **Scope**: Phase 1 of 3 (IcsDateValue and event range). Diff: `ics-date-time-correctness-ics-date-duration-value/plan...ics-date-time-correctness-ics-date-duration-value/p1` (PR #146)
- **Date**: 2026-12-25
- **Reviewer**: independent session (did not implement the phase); the placeholder report was not used
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING (F1) |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## What was checked

- Every method in the `IcsDateValue` contract against the helper it replaces (`icsDateOrDateTimeToIso`,
  `isoToIcsDate`, `isoToIcsDateTime`, `isoToFloatingIcsDateTimeInTzid`, `utcNowIcsDateTime`,
  `normalizeDateProp`, `existingValueAsIsoish` → `buildDtProp`, `addOneIcsDate`,
  `icsDateTimeCompareKey`, `parseDtStartFromIcs`). Error messages, trimming and the
  untrimmed-input-in-message behaviour match.
- All four rows of the `withMode` table, including the `nextTzid` fallback: `withMode({allDay:false})`
  on a TZID value keeps the TZID, which is what `buildDtProp` gets from the fallback today.
- TZID trimming: `patchEvent` already trims `patch.timezone` and `tzidFromParams` trims, so
  `normalizeTzid` changes nothing for reachable input (an empty `TZID=` is falsy in both).
- `resolveEventRange`: same bump condition and same message as `assertIcsEndAfterStart`.
- Characterization inline snapshots: CI runs with `CI=true`, so vitest fails on a mismatch instead of
  rewriting. The green run on #146 shows they match the current callers.
- Changed files: only `ics/values/`, `test/` and the change's own docs, as criterion 1.4 requires.

## Findings

### F1 — Characterization net misses three cases Phase 2 changes

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:72, nodes/NextcloudCalendar/test/ics.characterization.test.ts
- **Detail**: The plan's contract says `fromProperty` "reads `VALUE=DATE`". It does not: the kind comes
  from the value's shape, so `DTSTART;VALUE=DATE:20260511T100000` is `floating`. For Get that is
  today's output too, but `isAllDayProp` in `patchEvent.ts` honours the param, so Update treats that
  event as all-day (a Timezone patch turns it into `VALUE=DATE:20260511` / `20260512`). Once Phase 2
  swaps `isAllDayProp` for `kind === 'date'`, the same patch would rebind a TZID instead, and no test
  would fail. Two more Phase 2 paths had no test: a stored DATE DTEND under a timed DTSTART (today's
  error is `Invalid floating datetime for ICS conversion: 2026-05-12`; `withMode` would throw a
  different message), and the Get projection's RECURRENCE-ID fields and raw-value fallback for
  values it cannot parse (named in Phase 2 §3).
- **Fix**: Add characterization cases for the three paths, written from today's code, and document on
  `fromProperty` that the `VALUE` param is not read. Phase 2 then has to keep these or change them on
  purpose.
- **Decision**: FIXED. Three cases added in `ics.characterization.test.ts` (block "edge cases Phase 2
  must keep"), doc comment on `fromProperty`. Expected values were derived by tracing today's code; CI
  confirms them.

### F2 — Host-timezone run from the Testing Strategy not done

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: N/A (plan, Testing Strategy)
- **Detail**: The plan asks for one `TZ=America/Chicago npm run test` run. Phase 1 does not show one.
  The new code uses UTC methods and `Intl` with an explicit `timeZone` everywhere, so no leak is
  visible on reading.
- **Fix**: Run it once in Phase 2, when the callers move.
- **Decision**: SKIPPED. Not a Phase 1 success criterion, and the code reads safe; it fits Phase 2,
  where the callers change.

### F3 — Temporary copies of `hasExplicitUtcOrOffset` and `formatInstantAsFloatingInTzid`

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:14, :28
- **Detail**: Both helpers now exist in `dates.ts` and `IcsDateValue.ts`. This follows from the plan:
  Phase 1 must not touch callers, and Phase 2 §5 deletes the `dates.ts` copies.
- **Fix**: none in Phase 1.
- **Decision**: SKIPPED. Planned; Phase 2 removes the duplicates.

## Success criteria

| # | Criterion | Result |
|---|-----------|--------|
| 1.1 | `npm run test` | PASS in CI on #146; re-run on #147 after the fix (see PR body) |
| 1.2 | `npm run lint`, `npm run lint:safety` | PASS in CI (ci.yml runs both) |
| 1.3 | `npm run build` | PASS in CI |
| 1.4 | Snapshots written against unchanged callers | PASS: no file outside `ics/values/`, `test/` and the change docs changed |

No local run: the host has no node/npm, so CI (`ci.yml`: `npm ci`, lint, lint:safety, test, build) is the gate.
Phase 1 has no manual criteria.
