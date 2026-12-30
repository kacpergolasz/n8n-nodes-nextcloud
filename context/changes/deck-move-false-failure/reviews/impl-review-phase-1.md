<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Card Move False Failure

- **Plan**: context/changes/deck-move-false-failure/plan.md
- **Scope**: Phase 1 of 2 (`origin/main...deck-move-false-failure/p1`)
- **Date**: 2026-12-30
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Architecture | PASS |
| Success Criteria | PASS |

## Planned changes

| # | Planned change | Result |
|---|---|---|
| 1 | `parseEmpty` accepts any non-string body; a string fails without echoing it | MATCH (`nodes/shared/apiResult.ts:29-66`) |
| 2 | Helper unit tests | MATCH (`nodes/shared/test/apiResult.test.ts:54-86`; `success: false` pass-through kept) |
| 3 | Reorder doc line and two-card reply in the repository test | MATCH |
| 4 | Card → Move execute test | MATCH (`nodes/NextcloudDeck/test/cardMove.test.ts`), see F2 |
| 5 | Deck API notes | MATCH to the plan; the planned wording was wrong, see F1 |

No unplanned source changes. The other context edits are `change.md` status and Progress rows.
The "What We're NOT Doing" list is respected: Move output, the helper name, `parseWith`, entity
schemas and retry behaviour are unchanged, and no e2e was added in this phase.

## Design pattern

| ID | Result | Evidence |
|---|---|---|
| D1 | MET | `nodes/NextcloudDeck/repositories/DeckCard.repository.ts:261` returns `parseEmpty(...)`; no reorder schema |
| D2 | MET | `nodes/shared/test/apiResult.test.ts:55`; fails with `main`'s `apiResult.ts` |
| D3 | MET | `nodes/shared/test/apiResult.test.ts:74`, `nodes/shared/apiResult.ts:40-41` |
| D4 | MET | `nodes/NextcloudDeck/test/cardMove.test.ts:90-108`; fails with `main`'s `apiResult.ts` |

## Success criteria (run in this session)

| Check | Result |
|---|---|
| `npm test` | 52 files, 630 tests passed, no type errors |
| `npm run lint` | 0 errors, 5 warnings in `NextcloudNewsTrigger.node.ts` (file not touched) |
| `npm run lint:safety` | 0 errors, same 5 warnings |
| `npm run build` | successful |
| Changed tests against `main`'s `apiResult.ts` | 3 files fail (6 tests), 13 tests pass |
| CI on PR #181 (`build`, `change-checks`) | pass |

The phase has no manual checks.

## Findings

### F1 — Reorder reply is described as only the changed cards

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudDeck/context/api/documentation/openapi.md:106
- **Detail**: The row said the reply holds "the cards whose order changed", as the plan asked.
  Upstream `CardService::reorderCards` (`nextcloud/deck`, default branch) updates every card of
  the destination stack and puts each one into the returned list, whether its order changed or
  not. The plan's wording was wrong. Behaviour is unaffected because the node discards the reply.
- **Fix**: Say "all cards of the destination stack" in `openapi.md` and in the plan line that
  prescribed the wording.
- **Decision**: FIXED — profile rule P2 (a stale or wrong context document is a bug).

### F2 — Execute test copies the card shape instead of reusing `liveCard`

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudDeck/test/cardMove.test.ts:5
- **Detail**: The plan's Desired End State says unit tests build the reorder reply from the
  `liveCard` fixture. `cardMove.test.ts` writes two cards out by hand; `liveCard` is private to
  `DeckCard.repository.test.ts`. The reply is still a realistic list of cards and the test fails
  on the old rule, which is what D4 needs.
- **Fix**: Move `liveCard` to a shared fixture module and import it in both tests.
- **Decision**: SKIPPED — the node discards the reply, so the card fields do not affect what the
  test proves.
