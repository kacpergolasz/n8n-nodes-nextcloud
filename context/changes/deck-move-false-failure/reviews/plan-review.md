<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Card Move False Failure

- **Plan**: `context/changes/deck-move-false-failure/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-30 (rerun with the design-pattern skills; replaces the 2026-12-23 review)
- **Verdict**: SOUND (after fixes)
- **Findings**: 1 critical, 1 warning, 0 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | FAIL → PASS after F1 |

## Grounding

8/8 paths ✓, symbols ✓ (`parseEmpty` `apiResult.ts:48`, `parseWith` `:33`, import `DeckCard.repository.ts:13`, client `'' → undefined` at `deck.client.ts:211` / `news.client.ts:227` / `files.client.ts:250`, `setupOAuth2Suite` in `action-responses.e2e.test.ts:121`), brief↔plan ✓ (Design pattern row first, phases and decisions match).

Base: rebased from `main` @ 2ee1820 onto `main` @ 268efb9. None of the plan's source files changed on `main`. The e2e harness now shares one n8n login (`b0dfcf8`), and a new `change-checks` workflow was added. The plan now covers both.

Design pattern check: `none` inside the existing Repository pattern fits `design-patterns.md` "How to choose" 1–2. The bug is one rule in the shared helper. A per-operation schema or a wrapper would be the over-built option. D1–D4 are facts someone can point at. D2–D4 have Automated Verification bullets and Progress rows (1.6–1.8), and D1 is checked in the review.

Blast radius (verified inline): `parseEmpty` has 40 call sites across Deck, News and Files. No test outside `nodes/shared/test/apiResult.test.ts` depends on it rejecting arrays. Previous review findings (raw-body normalisation, node-run fixture, `e2e` label) are still reflected in Phase 2.

## Findings

### F1 — Manual "None" bullets have no Progress rows

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 and Phase 2, Manual Verification
- **Detail**: Each phase listed `- None — …` as a Success Criteria bullet with no matching `#### Manual` row in `## Progress`. That breaks the Progress↔Phase contract that `/10x-implement` parses. The 2026-12-23 review missed it.
- **Fix**: Turn the "None" lines into prose (no bullet). No Progress rows are needed.
- **Decision**: FIXED

### F2 — New `change-checks` CI job not in the success criteria

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 and Phase 2, Automated Verification
- **Detail**: `main` now runs `.github/workflows/change-checks.yml` on every PR (secrets, code scan, "tests that would also pass without the change"). The phases only named `ci.yml`, so a phase could be reported done with that job red (factory §4a).
- **Fix**: Add criteria and new Progress rows 1.9 and 2.3. Existing step titles stay unchanged. The Critical Implementation Details already say the new tests must fail on the old rule.
- **Decision**: FIXED
