<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Per-item `resource` / `operation` dispatch guard

- **Plan**: context/changes/deck-resource-item-index/plan.md
- **Scope**: Phase 1 of 1
- **Date**: 2026-12-11
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Plan vs diff (`git diff origin/master...HEAD`): all four planned changes are present and match their contracts
(safety-lint rule, three multi-item `execute()` tests, CI `npm test` step, roadmap closed). No
`execute()` body touched, Calendar and triggers untouched (per "What We're NOT Doing").

Success criteria run locally (Node 24.24.0, `npm ci`): `npm run lint` ✅, `npm run lint:safety` ✅,
`npm test` ✅ (314 tests, 3 new), `npm run build` ✅. Regression check: `NextcloudDeck.node.ts:86` set
to index `0` → `lint:safety` exits 1 (`86:42 no-restricted-syntax`) and the Deck multi-item test fails
(`Received: The resource "board" with operation "bogusC" is not supported.`); reverted. 1.6 (CI green
on the PR) is checked after publish. No manual criteria.

Test fake fidelity (plan's Critical Implementation Details): `getNodeParameter` is keyed by
`(name, index)` and throws on an out-of-range index or an unknown name, so it cannot pass against the bug.

## Findings

### F1 — Prettier reflowed an unrelated rule in eslint.safety.config.mjs

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: eslint.safety.config.mjs:26
- **Detail**: The `consistent-type-assertions` entry was collapsed to one line, and the order of the two existing rules changed, because the file on `master` was not Prettier-clean. No behavioural change.
- **Fix**: None needed; the file now matches the project's Prettier config.
- **Decision**: SKIPPED — formatting only, puts the file in line with the repo formatter; no rule behind reverting it.

### F2 — Selector only matches a literal `0` index

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: eslint.safety.config.mjs:31
- **Detail**: `getNodeParameter('resource', ZERO)` with a constant, or a template-literal name, would slip past the rule. The plan scoped the selector to literal arguments on purpose (avoid false positives on default-value zeros and `ILoadOptionsFunctions` reads); the multi-item tests cover behaviour for the existing nodes.
- **Fix**: None; matches the plan's precision requirement.
- **Decision**: SKIPPED — accepted by the plan's selector-precision design; no rule calls for a broader match.
