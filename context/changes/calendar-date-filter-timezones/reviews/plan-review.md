<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Calendar Get Many date filters

- **Plan**: context/changes/calendar-date-filter-timezones/plan.md
- **Mode**: Deep (checks run inline, without a sub-agent)
- **Date**: 2026-12-31
- **Verdict**: REVISE → SOUND after fixes
- **Findings**: 1 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | FAIL |

## Grounding
Paths ✓, symbols and callers ✓, brief↔plan ✓. Progress↔Phase ✗ (F1).

## Findings

### F1 — "Manual: None." bullets have no Progress rows

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phases 1–3, Success Criteria
- **Detail**: Each phase had a `- None.` bullet under Manual Verification with no matching Progress item, which breaks the format `/10x-implement` parses.
- **Fix**: Remove the three empty subsections.
- **Decision**: FIXED

### F2 — Update could write to a different URL than it read

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 3 — Listing and addressing
- **Detail**: The fallback was described for requests in general. `update.ts` builds one URL for GET and PUT; after a fallback the PUT must use the bare name, or it targets a second object.
- **Fix**: State that Update writes back to the URL its GET succeeded on.
- **Decision**: FIXED

### F3 — No sort position for an event without a readable start

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 — Get Many
- **Detail**: Such events are dropped today (`getAll.ts:91`). Without the filter they reach the sort with no key, and an undefined key makes the order unreliable.
- **Fix**: Return them, sorted last.
- **Decision**: FIXED

### F4 — A zero-length recurring event exactly at After is not returned

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: End-State Alignment
- **Location**: Phase 2 — Expand request
- **Detail**: Sabre's expand keeps an occurrence only if it ends after the window start.
- **Fix**: None in the node without widening the window.
- **Decision**: SKIPPED — server boundary behaviour, one instant wide.
