<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: ICS date/duration value class

- **Plan**: context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md
- **Scope**: All phases (1–3 of 3), `git diff origin/main...HEAD` at 3771337
- **Date**: 2026-12-29
- **Verdict**: APPROVED (after fixes)
- **Findings**: 0 critical, 1 warning, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING → fixed (F1) |
| Architecture | PASS |
| Success Criteria | PASS (manual 2.5 pending, see below) |

## What was checked

- Each planned change across all phases, traced against the code (sub-agent drift pass): `IcsDateValue` API and the `withMode` table, `resolveEventRange` (old message word for word), and the migration of `patchEvent.ts`, `build.ts`, the `ics/index.ts` projection and `GenericFunctions.ts`. Also: `dates.ts` removed (TEXT helpers in `text.ts`, as the plan allowed) and the Phase 3 DURATION rules. All MATCH.
- End-state grep (no date regex outside `ics/values/` and tests): no hits.
- Characterization snapshots, Phase 1 tip vs HEAD: one existing case changed. It is the old DURATION-only guard snapshot, replaced by the zero-DURATION error, which Phase 3 explains. Everything else is newly added cases.
- "What We're NOT Doing": nothing built from it (no `toInstant`, no #121 / #61 work, no `nodes/shared`, no `date_end` for DURATION events, no change under `resources/`).
- The phase reviews (3 implementation + 3 technical) were read; their FIXED items are in the code. This review does not repeat them.

## Success criteria (run locally on 3771337 + this review's fixes, Node 24)

| Command | Result |
|---|---|
| `npm ci` | pass |
| `npm run lint` | pass |
| `npm run lint:safety` | pass |
| `npm test` | pass: 49 files, 581 tests |
| `TZ=America/Chicago npx vitest run nodes/NextcloudCalendar` (plan Testing Strategy) | pass: 10 files, 223 tests |
| `npm run build` | pass |
| Phase 2 end-state grep | no hits |

Manual 2.5 (Create / Update / Get on a live Nextcloud match `main`) stays `- [ ]`. The live e2e (`e2e` label on the review PR) covers Create, Get, Update (summary), Get Many and Delete. It does not cover the all-day toggle or timezone Update, which only the n8n-cli scenarios exercise against a live instance.

## Findings

### F1 — Hardening from the technical reviews changes behaviour the plan promised to keep

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: `ics/values/IcsDateValue.ts:39,115-119`, `ics/serialize.ts:35-50`, `GenericFunctions.ts` (`parseDtStartFromIcs`)
- **Detail**: The plan promises byte-identical output and error messages. The technical reviews added fixes that change behaviour for bad input:
  - invalid IANA timezones are rejected (`Invalid timezone for ICS conversion`, where before a corrupt `TZID` was written or Intl's RangeError surfaced);
  - control characters other than tab in parameter values are rejected;
  - the `DTSTART` line regex can no longer span lines (ReDoS fix);
  - new messages for an out-of-range year, a malformed DURATION, and DURATION without DTSTART.

  The fixes are right (profile X4), but neither the plan nor the CHANGELOG recorded them. The CHANGELOG only had the Phase 3 entry.
- **Fix**: Added a `## Addenda` section to plan.md listing each change with its source review, and three `### Fixed` entries to the CHANGELOG.
- **Decision**: FIXED — one clear fix, LOW impact (factory §6); a stale plan is a bug (P2).

### F2 — Progress SHAs point at commits that are no longer on the branch

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: plan.md `## Progress`
- **Detail**: 1e98e72, fabf047 and 3529952 were left behind by the stack rebases. The same commits are now a940d97, 6d0cd13 (same patch-id) and aa65544 (rebased with conflict resolution).
- **Fix**: Progress now cites the current SHAs; the step titles are unchanged.
- **Decision**: FIXED

### F3 — New test file is not Prettier-formatted

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `nodes/NextcloudCalendar/test/ics.parameterSafety.test.ts`
- **Detail**: It fails `prettier --check`. CI has no Prettier step, so nothing caught it. Two other touched files (`GenericFunctions.ts` and its test) fail too, but they already failed on `main`, so they are left alone to keep the diff narrow.
- **Fix**: `prettier --write` on the new file only.
- **Decision**: FIXED

### F4 — `IcsDuration.addTo` builds DATE-TIME digits itself

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architecture
- **Location**: `ics/values/IcsDuration.ts:114-133`
- **Detail**: The end state says `IcsDateValue` owns date formatting and shifting. `addTo` instead formats digits and re-parses them through a synthetic `DTSTART` property. This stays inside `ics/values/` and is tested, but a `plusSeconds` on `IcsDateValue` would fit the intent better.
- **Fix**: Move the arithmetic into an `IcsDateValue` method when #60/#121 add `toInstant()`.
- **Decision**: SKIPPED — observation with no rule behind it; inside the module boundary and covered by tests.

## Triage summary

Fixed: F1, F2, F3 (3) · Skipped: F4 (1) · Pending: none · Deferred: none
