<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Calendar Update Fields All Day Default

- **Plan**: context/changes/calendar-allday-update-default/plan.md
- **Scope**: All phases (Phase 1 of 1), `git diff origin/main...calendar-allday-update-default/review` (`origin/main` @ dace58d; the stack's bottom is 0 commits behind it)
- **Date**: 2026-12-29
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 2 observations

Feature review run as `calendar-allday-update-default`. The dispatcher sent `suite-partial-update`, which is the archived change (see `change.md`).

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING (F1, fixed) |
| Architecture | PASS |
| Success Criteria | PASS (1.7 manual, pending) |

## Plan adherence

| Planned change | Where | Verdict |
|---|---|---|
| All Day → `options`, default `keep`, Keep Current / All Day / Timed; description names the Start+End need | `nodes/NextcloudCalendar/resources/event/index.ts:122-134` | MATCH |
| Parser maps `keep` → omitted, `allDay`/`true` → `true`, `timed`/`false` → `false`, other → error naming All Day | `nodes/NextcloudCalendar/resources/event/update.ts:20-42,68-73` | MATCH (plus old string/number forms, F1) |
| Execute-level `eventUpdate` tests, production path, stubbed HTTP | `nodes/NextcloudCalendar/test/eventUpdate.test.ts` | MATCH |
| CHANGELOG, update-convention rule 5, roadmap status | `CHANGELOG.md`, `context/foundation/update-convention.md:35`, `context/foundation/roadmap.md:370` | MATCH |
| `EventUpdatePatch` and the guard unchanged; no Create All Day; no new e2e; no suite-wide boolean audit | — | respected |

Files in the diff but not in the plan: `GenericFunctions.ts`, `ics/patchEvent.ts`, `test/calendarOrigin.test.ts`, all from technical-review F3 (F1 below).

## Findings

### F1 — Plan did not record the scope added in the phase reviews

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: context/changes/calendar-allday-update-default/plan.md (What We're NOT Doing; Phase 1 §2)
- **Detail**: The code goes past the plan in three ways, each decided in a phase review: a Calendar URL origin check (`GenericFunctions.ts`, all five operations), Timezone validation in the patcher (`ics/patchEvent.ts` `assertSafeTzid`), and old string/number forms of All Day. The plan still said "No change to the patcher" and "No timezone/VTIMEZONE work", and its parser contract listed only booleans. The CHANGELOG has all three; the plan and brief did not. A stale plan is a bug (P2), and the archive would keep it.
- **Fix**: Add an Addendum to the plan that lists each addition with its review finding and commit, and note it in the brief's Scope.
- **Decision**: FIXED in this review (plan Addendum, brief Scope). Rule: §6 fix-now, WARNING with one clear fix and LOW impact.

### F2 — Progress SHAs point at a commit that is not on the stack

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/changes/calendar-allday-update-default/plan.md (Progress 1.1–1.6)
- **Detail**: Rows 1.1–1.6 end in `— b936ac7`, the phase commit from before the stack was rebased onto `main`. On the stack the same commit is `0a17153`; `b936ac7` is on no remote branch.
- **Fix**: Replace the suffix with `0a17153` (titles unchanged).
- **Decision**: FIXED in this review. A one-line fix to a document that would otherwise be archived with a dead reference.

### F3 — Manual step 1.7 still open

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/changes/calendar-allday-update-default/plan.md (Progress 1.7)
- **Detail**: How the n8n editor shows Keep Current / All Day / Timed, and a workflow saved with the old boolean, is not verified. The technical review found that `n8n-workflow` 2.35.0 keeps a stored boolean unchanged; the editor and `n8n-core` are not installed on this host, and Docker is not reachable, so `test/n8n-cli/calendar/` cannot run here.
- **Fix**: None in code. It stays `- [ ]` and is listed under Manual checks for Kacper.
- **Decision**: SKIPPED. It is an observation, and the plan already accepts the step as manual.

## Success criteria

| Criterion | Result |
|---|---|
| 1.1 regression case | Passes. It failed on the plan branch (phase review). |
| 1.2 `npm test` | Pass locally: 49 files, 490 tests |
| 1.3 `npm run lint` | Pass locally |
| 1.4 `npm run lint:safety` | Pass locally |
| 1.5 `npm run build` | Pass locally |
| 1.6 CI on the phase PR | #152 green (per the phase review); this PR: see its checks |
| 1.7 editor check | Pending, manual (F3) |

Deferred from the phase reviews and still open: #158 (multi-day timed → All Day drops the last day).
