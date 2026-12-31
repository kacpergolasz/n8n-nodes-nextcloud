<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Card Move False Failure

- **Plan**: context/changes/deck-move-false-failure/plan.md
- **Scope**: Phase 2 of 2
- **Date**: 2026-12-30
- **Verdict**: APPROVED
- **Findings**: 0 critical 1 warnings 1 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING (F1, fixed) |
| Scope Discipline | PASS |
| Architecture | PASS |
| Success Criteria | PASS |

## Evidence

- Scope: `git diff deck-move-false-failure/p1-review...deck-move-false-failure/p2`
  (`action-responses.e2e.test.ts`, the e2e README, one Progress row). Drift was checked
  inline by the review session, without a sub-agent.
- All three planned changes are present: the 12 planned Deck replies with the 2xx,
  `parseEmpty` and non-empty reorder assertions; Card → Move through the node on its own
  fixture with the server-side `stackId` read-back; the README row. No ACL e2e and no retry
  logic, as "What We're NOT Doing" requires.
- The plan's Design Pattern rows D1–D4 all belong to Phase 1.
- Local: `npm ci`, `npm test`, `npm run lint`, `npm run lint:safety` (0 errors, 5 warnings
  in an untouched file), `npm run build` passed.
- CI on the phase PR #187: `build`, `change-checks`, `e2e` passed; the e2e log shows 65 of
  65 tests, 18 of them in `action-responses.e2e.test.ts`, including
  "should have moved the card on the server".
- Manual verification: the plan has none for this phase.

## Findings

### F1 — Unplanned label fallback in the Deck fixture crashes if taken

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: test/e2e/action-responses.e2e.test.ts:142
- **Detail**: The plan asks for a board "with its default labels". The code added a branch
  that creates a label when there is none. Inside it, `const label` shadows the `label`
  parameter and reads itself in its own initializer, so the branch throws
  `ReferenceError: Cannot access 'label' before initialization` (`tsc`: TS2448). It never
  runs while Deck creates default labels, and the e2e files are not type-checked, so
  nothing reported it.
- **Fix**: Remove the fallback and fail with the board reply if it has no default label.
- **Decision**: FIXED — fallback removed.

### F2 — Share delete reply check passes on a reply that is not OCS

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: test/e2e/action-responses.e2e.test.ts (`bodyForParseEmpty`)
- **Detail**: The helper passes `ocs.data` to `parseEmpty`, as the plan says. A 2xx reply
  without an OCS envelope would become `undefined` and be accepted.
- **Fix**: Fail in the helper when the envelope is missing.
- **Decision**: SKIPPED — the node chain runs share delete through the production OCS
  unwrapping and reads the server back (404), so a bad reply is still caught.
