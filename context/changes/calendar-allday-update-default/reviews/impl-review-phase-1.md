<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Calendar Update Fields All Day Default

- **Plan**: context/changes/calendar-allday-update-default/plan.md
- **Scope**: Phase 1 of 1 (`git diff calendar-allday-update-default/plan...calendar-allday-update-default/p1`, PR #152)
- **Date**: 2026-12-25
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 2 observations

Independent review. The earlier placeholder was not used as input.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING (F1 fixed, F2 pending manual) |

### Plan adherence: what was checked

| Planned change | File | Verdict |
|---|---|---|
| `allDay` becomes `options`, default `keep`, Keep Current / All Day / Timed, description names the Start+End need | `nodes/NextcloudCalendar/resources/event/index.ts:122-134` | MATCH |
| Parser: `keep` → omitted, `allDay`/`true` → `true`, `timed`/`false` → `false`, other → error naming All Day; "Select at least one field" text unchanged | `nodes/NextcloudCalendar/resources/event/update.ts:20-31,57-62` | MATCH (kept private, tested through `eventUpdate`, as the plan allows) |
| Execute-level tests, all 7 listed cases, stub style of `getAll.test.ts` | `nodes/NextcloudCalendar/test/eventUpdate.test.ts` | MATCH |
| CHANGELOG Changed + Fixed, update-convention rule 5, roadmap status | `CHANGELOG.md`, `context/foundation/update-convention.md:35`, `context/foundation/roadmap.md:370` | MATCH |
| No patcher / `EventUpdatePatch` change, no Create All Day, no e2e, no suite-wide boolean audit | — | respected |

`EventUpdatePatch.allDay` stays `boolean | undefined` (A4). No other code, fixture or pin-data file references the old boolean option.

## Findings

### F1 — Positive Timed path has no automated test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: nodes/NextcloudCalendar/test/eventUpdate.test.ts
- **Detail**: The tests prove that `timed` maps to `allDay: false` only through the guard error. Plan Manual Testing step 3 ("with Start and End → event becomes timed") was left manual, though it can run against the stubbed HTTP helper (profile Q2).
- **Fix**: Add an `eventUpdate` case: all-day ICS + `{ allDay: 'timed', start, end }` → PUT body has `DTSTART:20260511T100000Z` / `DTEND:20260511T110000Z` and no `VALUE=DATE`.
- **Decision**: FIXED (f372a2b). Rule: §6 fix-now, WARNING with one clear fix and LOW impact.

### F2 — Saved-boolean behaviour in a real n8n not verified

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/changes/calendar-allday-update-default/plan.md (Progress 1.7)
- **Detail**: The legacy-boolean tests stub `getNodeParameter`. Whether real n8n hands a stored `true`/`false` to an `options` parameter unchanged, and how the editor shows it, is only checked by manual step 1.7. It stays `- [ ]`: this host has no node binary and no n8n-cli credentials, so `test/n8n-cli/calendar/` cannot run here. As far as I know, n8n flags an unknown options value only in the editor UI ("value not supported") and does not block execution. This should be confirmed.
- **Fix**: None in code. Kept in **Manual checks for Kacper**.
- **Decision**: SKIPPED. It is an OBSERVATION with no rule behind it, and the plan already accepts it as a manual step.

### F3 — "Keep Current" alone reports "Select at least one field"

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: nodes/NextcloudCalendar/resources/event/update.ts:69-73
- **Detail**: A user who added only All Day and left it at Keep Current gets "Select at least one field to update (… all day …)", even though All Day is visibly added. This matches the empty-Timezone behaviour and the plan's contract ("`keep` alone counts as no field selected").
- **Fix**: None. The behaviour follows the plan contract.
- **Decision**: SKIPPED. It is an OBSERVATION and the plan asks for this behaviour.

## Success criteria

| Criterion | Result |
|---|---|
| 1.1 regression case fails on main, passes after | On the plan branch, `'keep'` fails `parseRequiredBoolean`, so the case fails there. The implementer reported 4 failed / 3 passed before the change. Passes in CI. |
| 1.2–1.5 `npm test`, `lint`, `lint:safety`, `build` | CI `build` job (runs all four) green on #152 and #153. This review host has no node binary, so CI is the only place they run. Re-run on the review branch after F1: see PR #153. |
| 1.6 CI green on phase PR | #152 `build` pass, `e2e` skipped (not labelled) |
| 1.7 manual editor check | pending (F2) |
