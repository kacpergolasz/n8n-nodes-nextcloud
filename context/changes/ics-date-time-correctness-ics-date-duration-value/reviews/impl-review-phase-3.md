<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: ICS date/duration value class, Phase 3 (IcsDuration and DURATION-only events)

- **Plan**: `context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md`
- **Scope**: Phase 3 of 3 (`git diff …/p2-review...…/p3`, commits 3529952, 4860d28)
- **Date**: 2026-12-25
- **Reviewer**: independent session (not the one that built the phase; PR #155)
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings (both FIXED), 3 observations (SKIPPED)

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | WARNING (F1, fixed) |
| Success Criteria | WARNING (F2, fixed) |

## Plan check

| Planned change | File | Verdict |
|---|---|---|
| `IcsDuration`: `parse`, `toIcsValue`, `isPositive`, `isWholeDays`, `addTo` (nominal days and weeks, wall-clock time parts) | `ics/values/IcsDuration.ts` | MATCH |
| Timed → timed without End: new DTSTART, DURATION kept | `ics/patchEvent.ts:238-242` | MATCH |
| → all-day, whole-day DURATION: DTSTART written, DURATION kept | `ics/patchEvent.ts:238-242` | MATCH |
| → all-day, time-of-day DURATION: DTEND = Start + DURATION through `resolveEventRange`, DURATION removed | `ics/patchEvent.ts:219-236` | MATCH |
| Zero or negative DURATION: clear error, nothing written | `ics/patchEvent.ts:211-216` | MATCH (throws before any date mutation) |
| End in the patch keeps today's rule; all-day → timed guard still applies | `ics/patchEvent.ts:188-194`, `244-272` | MATCH |
| A kept DURATION does not count as a change for SEQUENCE (plan review F5) | `ics/patchEvent.ts:238` | MATCH (test "does not bump SEQUENCE…") |
| DST limit documented in a code comment (S5) | `ics/patchEvent.ts:220-222` | MATCH (placement, see F4) |
| Tests: duration parse/format/add; the DURATION-reject test replaced by the four rules | `test/ics.values.test.ts`, `test/ics.patch.test.ts` | MATCH (gaps, see F2) |
| `IcsDuration` exported from `ics/index.ts` | `ics/index.ts:16` | EXTRA, benign (next to the `IcsDateValue` export) |
| Characterization snapshot for the DURATION guard moved to the new positive-DURATION message | `test/ics.characterization.test.ts:498-515` | Expected: the guard it locked was removed by this phase |

## Success criteria

| Check | Result |
|---|---|
| 3.1 `npm run test` | Pass in CI: PR #155 run 51858907409, PR #156 run 51858912449 (the `build` job runs `npm ci`, lint, safety lint, test and build) |
| 3.2 `npm run lint`, `npm run lint:safety` | Pass in CI (same runs) |
| 3.3 `npm run build` | Pass in CI (same runs) |
| Review fixes | CI on PR #156 after the fix commit (see PR body) |

There is no node, npm or Docker access on the review host, so all checks ran in CI. Plan "Manual Testing
Steps" 2 (import a DURATION `.ics` into a live Nextcloud, change only Start from n8n, check the length is
kept) has no Progress row and needs a live instance. It is listed for Kacper in the PR.

## Findings

### F1 — CHANGELOG still describes the removed DURATION guard

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: CHANGELOG.md:8 (`[Unreleased]`); the old entry is under `[0.3.3]`
- **Detail**: Phase 3 changes public behaviour (profile A8): Update on a DURATION-only event no longer
  fails for Start / All Day / Timezone. The `[0.3.3]` entry says these patches get "a clear error", and
  `[Unreleased]` has nothing for the new behaviour. User-visible Calendar changes get a CHANGELOG line in
  this repo, and profile P2 counts a stale doc as a bug.
- **Fix**: Add a `### Changed` entry under `[Unreleased]` with the new rules (kept DURATION, DTEND for
  all-day with a time-of-day DURATION, error for a zero, negative or malformed DURATION).
- **Decision**: FIXED (`CHANGELOG.md`, `[Unreleased]` → `### Changed`)

### F2 — No patch test for all-day DURATION-only events or a malformed DURATION

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: nodes/NextcloudCalendar/test/ics.patch.test.ts:395
- **Detail**: The new patch tests all start from a timed `DTSTART:…Z`. Two reachable paths have no test
  through `patchEventCalendar`: (a) an all-day event stored as `DTSTART;VALUE=DATE` + `DURATION:P1D`
  (the way many clients write all-day events) moving its Start, which goes through `fromInput` in
  all-day mode and the keep-DURATION branch; (b) an unparseable DURATION, where `IcsDuration.parse` now
  throws `Invalid DURATION value: …` in place of the old guard. Profile Q2: logic a script can test gets
  a test.
- **Fix**: Add two `ics.patch.test.ts` cases: the all-day move (DTSTART becomes `VALUE=DATE:20260514`,
  `DURATION:P1D` kept, no DTEND), and `DURATION:P1X` rejected with nothing written.
- **Decision**: FIXED (two tests after "rejects a zero or negative DURATION…")

### F3 — All-day conversion differs between DURATION and DTEND storage

- **Severity**: 💬 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudCalendar/ics/values/IcsDuration.ts:110-113, nodes/NextcloudCalendar/ics/patchEvent.ts:223
- **Detail**: Switching to all-day, the DURATION path adds the duration to the all-day Start date and
  rounds time-of-day parts up (`ceil(seconds / 86400)` days). The DTEND path takes the date part of the
  stored DTEND. For the same event, 09:00 + `P1DT1H` (or `PT25H`) gives a two-day all-day event from
  DURATION but a one-day event from `DTEND:…T100000`. This follows the plan text ("End = Start +
  DURATION"), and the DURATION result arguably fits better (it covers every day the event touched).
- **Decision**: SKIPPED. Follows the plan, and the case is rare (multi-day DURATION with time parts on a
  DURATION-only event switched to all-day). The DTEND path is Phase 2 behaviour, locked byte-identical.

### F4 — DST-limit comment sits on the DATE-only branch

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: nodes/NextcloudCalendar/ics/patchEvent.ts:220-222
- **Detail**: The S5 comment ("off by the DST shift for a TZID event") is on the all-day branch, where
  `addTo` only does DATE arithmetic. No Update path computes a timed end from DURATION: timed events keep
  DURATION as stored. The wall-clock limit applies only to `IcsDuration.addTo` on TZID values, and its
  doc comment already says "no timezone-aware arithmetic".
- **Decision**: SKIPPED. The comment is harmless, and `addTo`'s own doc states the limit where it applies.

### F5 — Unrelated reformatting in test files

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: nodes/NextcloudCalendar/test/ics.patch.test.ts:1, 73, 189, 449, 489; nodes/NextcloudCalendar/test/ics.values.test.ts:242
- **Detail**: Several unchanged tests were re-wrapped (Prettier, `printWidth: 100`). There is no change
  in behaviour, but it adds noise to the phase diff.
- **Decision**: SKIPPED. Formatting only, and it matches the repo's Prettier config.
