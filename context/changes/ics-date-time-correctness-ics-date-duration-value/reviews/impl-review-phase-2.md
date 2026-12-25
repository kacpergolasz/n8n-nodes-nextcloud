<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: ICS date/duration value class — Phase 2: Migrate Calendar callers

- **Plan**: `context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md`
- **Scope**: Phase 2 of 3 (`git diff …/p1-review...…/p2`, commits fabf047, cba6d8c; PR #150)
- **Date**: 2026-12-25
- **Phase issue**: #141 (feature #59)
- **Reviewer**: independent session (the implementing session's placeholder was not used)
- **Verdict**: APPROVED (two warnings, both FIXED in this review, 41c81ea + 420e72f)
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING (F1, F2: fixed) |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## What was checked

- Every planned change against the code: `patchEvent.ts` (helpers replaced by `IcsDateValue` +
  `resolveEventRange`, guard messages unchanged), `build.ts`, `ics/index.ts` (projection through
  `fromProperty(...).toGetOutput()` with the raw fallback, exports updated), `GenericFunctions.ts`
  (`parseDtStartFromIcs` → `wallClockAsUtcMs()`, `toCalDavUtcStamp` → `fromInstant`, #121 noted,
  `icsDateOrDateTimeToIso` re-export dropped), `dates.ts` → `text.ts` (TEXT helpers only, as the
  plan's rename rule says), `ics.dates.test.ts` removed (its cases already live in
  `ics.values.test.ts`), `ics.patch.test.ts` import-only changes. All MATCH.
- Old vs new semantics line by line for each removed helper: error order and messages
  (missing-value guard before conversion, `Invalid floating datetime …` for a DATE DTEND under a
  timed mode, lowercase `z` still unparsed), change detection (`normalizeDateProp` key vs
  `equals`), Create's DTSTAMP / DTSTART / DTEND order and params. Two drifts found (F1, F2).
- Plan grep for date regexes outside `ics/values/` and `test/`: prints nothing. No other importer
  of the deleted functions remains in the repo.
- `ics.characterization.test.ts` is not touched by the phase commits (no snapshot change).
- No later phases' assumptions broken; Phase 3 (DURATION) has not started, nothing above this
  branch to restack.

## Findings

### F1 — withMode keeps a stored TZID the target mode does not carry

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDateValue.ts:183 (used by `patchEvent.ts` `existingValueInMode`)
- **Detail**: Before the migration, Update rebuilt every reused value from an ISO string, so the
  output TZID was always the target mode's (`nextTzid`, from DTSTART). `withMode` returns `this`
  when the target has no TZID, and for `date → all-day`, so a stored TZID survives where it used to
  be dropped. Two reachable cases changed ICS and SEQUENCE, against the plan's "byte-identical"
  end state: (a) DTSTART floating without TZID, DTEND `TZID=Europe/Warsaw` — patching Start used
  to rewrite DTEND without TZID (changed), now DTEND is kept with TZID; (b) an all-day DTSTART with
  a stray `TZID` param under an All Day patch used to be rewritten as `VALUE=DATE` only (SEQUENCE
  bump), now it is left as is and `changed` is false. The characterization suite had no mixed-TZID
  case, so "no snapshot change" did not catch it. The plan's table row ("TZID kept (nextTzid falls
  back to Y)") meant the TZID is kept *through the target mode*, not by the value.
- **Fix A ⭐ Recommended**: make the target mode authoritative in `withMode` (drop a TZID the mode
  does not carry), update the one Phase 1 unit test that encoded the old reading, and lock both
  cases in the characterization suite.
  - Strength: restores the old output exactly in every path; Update already passes DTSTART's TZID
    as the target, so the common TZID case (characterization "timed without TZID keeps TZID Y")
    is unchanged.
  - Tradeoff: changes one Phase 1 unit expectation (`withMode({allDay:false})` on a TZID value).
  - Confidence: HIGH — traced against the removed `existingValueAsIsoish` → `buildDtProp` code.
  - Blind spot: CI only (no local node); the new tests run there.
- **Fix B**: keep `withMode`, strip the TZID in `patchEvent.ts`.
  - Strength: no Phase 1 contract change.
  - Tradeoff: needs a second way to build a TZID-less value outside the class, or a re-parse hack;
    leaves a `withMode` that disagrees with its only caller.
  - Confidence: MED.
  - Blind spot: None significant.
- **Decision**: FIXED via Fix A (41c81ea) — one clear fix that matches the plan's intent, MEDIUM impact (factory §6). Changing ICS output here is #60's job, not this refactor's.

### F2 — TZID is lost when the stored value does not parse

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudCalendar/ics/index.ts:39, nodes/NextcloudCalendar/ics/patchEvent.ts:174
- **Detail**: `propTzid` and Update's `nextTzid` read `IcsDateValue.fromProperty(prop)?.tzid`,
  which is `undefined` whenever the value does not parse. The removed `tzidFromParams` read the
  param regardless. Get now omits `start_tzid` / `end_tzid` / `recurrence_id_tzid` for a property
  like `DTSTART;TZID=Europe/Warsaw:20260511T1000`, and Update over a stored
  `DTSTART;TZID=Europe/Warsaw:2026-05-11T10:00:00` writes floating values without TZID instead of
  keeping Europe/Warsaw.
- **Fix**: add `IcsDateValue.tzidFromParams(params)` (the class's own `readTzid`) and use it in
  both places; lock both cases in the characterization suite.
- **Decision**: FIXED (41c81ea) — WARNING, one clear fix, LOW impact.

### F3 — Unreachable missing-value throw in valueForMode

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts:94-105
- **Detail**: `valueForMode` throws a copy of the missing-DTSTART/DTEND message, but the
  `hasStart` / `hasEnd` guard above it always fires first.
- **Fix**: none needed; it is a harmless defensive branch.
- **Decision**: SKIPPED — observation with no rule behind it; Phase 3 rewrites this block for DURATION.

### F4 — `patch.start === ''` now hits the conversion error, not the missing-value guard

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts:194
- **Detail**: `hasStart` tests `!== undefined` where the old code tested truthiness of
  `patch.start ?? …`. An empty string would now give `Invalid floating datetime …` instead of the
  missing-DTSTART message. Not reachable from the node: `resources/event/update.ts:40` goes
  through `parseRequiredString`, which rejects `''`.
- **Fix**: none needed.
- **Decision**: SKIPPED — unreachable from the only caller.

## Success criteria

| Row | Check | Result |
|-----|-------|--------|
| 2.1 | `npm test` | CI `build` job green on PR #150, and on this PR after the fixes (run 51857436819: 48 test files pass) (no node on the review host; CI is the runner) |
| 2.2 | date-regex grep outside `ics/values/` and `test/` | prints nothing (run locally) |
| 2.3 | `npm run lint`, `npm run lint:safety` | CI green |
| 2.4 | `npm run build` | CI green |
| 2.6 | characterization suite, no snapshot change | phase commits do not touch it; this review only adds four cases |
| 2.5 | Manual: live Nextcloud Create / Update / Get vs `main` | pending, left unchecked for Kacper (needs a live instance) |

Progress rows 2.1–2.4 and 2.6 carry evidence (commit + CI); 2.5 is correctly left `[ ]`.
