<!-- PLAN-REVIEW-REPORT -->
# Plan Review: ICS date/duration value class

- **Plan**: context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md
- **Mode**: Deep
- **Date**: 2026-12-24
- **Verdict**: REVISE → SOUND after fixes
- **Findings**: 0 critical, 3 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | WARNING |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding
6/6 paths ✓ (`ics/patchEvent.ts`, `ics/build.ts`, `ics/index.ts`, `ics/dates.ts`, `GenericFunctions.ts`, `test/ics.dates.test.ts`), 8/8 symbols ✓ (`existingValueAsIsoish`, `buildDtProp`, `addOneIcsDate`, `normalizeDateProp`, `assertIcsEndAfterStart`, `parseDtStartFromIcs`, `toCalDavUtcStamp`, `icsDateOrDateTimeToIso`), brief↔plan ✓, Progress↔Phase ✓. Phase 2 grep check run against `main`: lists the 12 current regex sites.

## Findings

### F1 — `isAfter` throwing on mixed kinds breaks reachable inputs

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Architectural Fitness
- **Location**: Phase 1 §1 (`isAfter`), Key Discoveries
- **Detail**: The plan said Start and End "always share one mode after `buildDtProp`" and had `isAfter` throw on mixed kinds. That is false. `isoToIcsDateTime` gives `utc` for `…Z` input and `floating` otherwise, so Create with Start `2026-05-10T09:00:00Z` and End `2026-05-10T10:00:00`, or Update with a `…Z` Start over a stored floating DTEND without TZID, yields a utc/floating pair. Today `icsDateTimeCompareKey` compares digits with `Z` stripped and accepts them. A throw would be a new error, which breaks the plan's byte-identical promise and profile A8.
- **Fix**: `isAfter` keeps today's digit comparison for utc vs floating (documented as a legacy rule); only `date` vs date-time throws, which no caller produces. Key Discoveries and the test list updated.
  - Strength: no behaviour change; the rule is now explicit and tested.
  - Tradeoff: keeps a semantically loose comparison; a later correctness change can tighten it once `toInstant()` exists.
  - Confidence: HIGH — traced through `buildDtProp` (`patchEvent.ts:97-121`) and `build.ts:25-27`.
  - Blind spot: None significant.
- **Decision**: FIXED — profile A8 picks the only compatible option.

### F2 — `withMode` "keeps current wall-clock semantics" is too vague

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 §1
- **Detail**: Replacing the `existingValueAsIsoish` → `buildDtProp` round-trip is the subtlest part of the refactor (UTC → all-day takes the UTC date digits; UTC → TZID projects via `Intl`; floating digits are rebound to a new TZID unchanged). The plan left the implementer to rediscover each case.
- **Fix**: Added a conversion table (stored kind × target mode) to the `IcsDateValue` contract.
- **Decision**: FIXED

### F3 — "Byte-identical" has no direct check

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 tests, Phase 2 success criteria
- **Detail**: The only proof that output is unchanged was the existing suites (which assert selected properties, not whole ICS) plus a manual live check. Profile Q2 prefers an automated check.
- **Fix**: Phase 1 adds `test/ics.characterization.test.ts`: inline snapshots of serialized Create / Update ICS and the Get projection, written against the current code, covering the `withMode` table, mixed pairs, the same-day bump, a no-op patch and the guard messages. Phase 2 must pass with no snapshot change. Progress steps 1.4 and 2.6 added.
- **Decision**: FIXED

### F4 — Importers of deleted helpers not listed

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 §5
- **Detail**: `GenericFunctions.ts:19-26` re-exports `icsDateOrDateTimeToIso` (tested at `test/GenericFunctions.test.ts:298-301`), and `test/ics.patch.test.ts` imports `tzidFromParams`. The plan did not say what happens to them.
- **Fix**: Phase 2 §5 lists them. The re-export is dropped and its test moves; the patch tests read `IcsDateValue.fromProperty(prop)?.tzid`. `toCalDavUtcStamp` stays exported.
- **Decision**: FIXED

### F5 — Phase 3 SEQUENCE rule and DST limit not stated

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 3 §2
- **Detail**: The plan didn't say whether a kept DURATION counts as a change (SEQUENCE bump), and the wall-clock DST limit was only in the brief.
- **Fix**: Phase 3 §2 states that only a changed DTSTART, a written DTEND or a removed DURATION sets `changed`. It also documents the DST limit (S5) with its trigger.
- **Decision**: FIXED

## Triage summary

Fixed: F1, F2, F3, F4, F5 (5) · Pending: none · Deferred: none · Skipped: none
Verdict after fixes: SOUND
