<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Operation Tests Through `execute`

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 1 of 4
- **Date**: 2026-12-30
- **Reviewed**: `suite-operation-tests/plan...suite-operation-tests/p1` (953e761)
- **Verdict**: REJECTED (as built; all three findings are fixed on the review branch)
- **Findings**: 1 critical, 2 warnings, 0 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | FAIL |
| Scope Discipline | PASS |
| Architecture | FAIL |
| Success Criteria | PASS |

## Checks on the phase as built

- `npm test`: 645 passed, 4 skipped. `npm run lint`: 0 errors (5 warnings in `NextcloudNewsTrigger`). `npm run lint:safety`, `npm run build`: pass.
- D1: no `vi.mock`/`vi.spyOn` in the operations test. D2: no `shared/test` path in `dist/`. D3: self-test passes (8), but see F3.
- 1.7: the `reply-fixtures` artifact of run 52753395955 matches the committed fixtures; only the README differs, by a note added by hand.
- The four skipped tests, unskipped, fail with the symptom of #118 and #122. Both issues have the comment the plan asks for.
- 1.9 (manual) is still pending.

## Method

46 faults were injected one at a time into the Deck production code (every per-item parameter read moved to item 0, plus body fields), running the Deck operations test each time. 18 survived. The five faults listed in the plan did not reach any of them.

Three survivors are not findings: `type` in card create (two faults) is a hidden parameter whose only value is `plain`.

## Findings

### F1 — Card move has no test that runs

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts (`card move`)
- **Detail**: The only move test is `it.skip` (#118). The plan allows deleting the `reorderCard` stub "once the operations test checks the reorder URL and body"; the stub was deleted, but that check never runs. With the reorder URL changed to `…/WRONG`, the whole suite passes (645 tests), so the phase removed coverage that existed before.
- **Fix**: Add a running test that asserts both reorder requests and `pairedItem`, with `continueOnFail` on so it holds before and after #118 is fixed. The skipped test keeps the output shape.
- **Decision**: FIXED

### F2 — Body and item-index faults pass the Deck tests

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts
- **Detail**: The Desired End State says a fault in any operation's body or item index fails at least one test. These passed:
  - `resource` and `operation` read at item 0 (every test uses one operation for both items);
  - `limit` in board and stack Get Many, `stackFilter` in card Get Many;
  - `dueDate` in card create and update (never set), `clearDueDate` (the recorded card has no due date to clear);
  - dropping the current title, color, archived or due date from the update bodies.
- **Fix**: Vary the parameters between items, add one mixed-operation run, and for `duedate` and `archived` override that one field on the recorded reply in the test.
  - Strength: No production change; the raw fixtures stay as recorded.
  - Tradeoff: Two replies are no longer exactly as recorded. Re-recording with a due date and an archived board would avoid that, at the cost of replacing every fixture.
  - Confidence: HIGH — the same faults were re-run after the fix.
  - Blind spot: The `+00:00` due date format in the override was not recorded from Deck.
- **Decision**: FIXED

### F3 — The harness lets `continueOnFail` hide strictness failures (D3 not met)

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architecture
- **Location**: nodes/shared/test/executeHarness.ts
- **Detail**: An extra request or an unknown parameter only throws into the node. With `continueOnFail` the node turns it into an error item and `runExecute` resolves. D3 says the harness itself fails the test. Later phases depend on this contract.
- **Fix**: Record each violation and throw it after the node returns; add self-tests.
- **Decision**: FIXED

## After the fixes

- The same 46 faults: 44 fail a test; the two left are the hidden `type` parameter.
- The plan's five faults and the reorder URL fault each fail a test.
- `npm test`: 648 passed, 4 skipped. `npm run lint`: 0 errors. `npm run lint:safety`, `npm run build`: pass. D1, D2 hold; D3 now holds with `continueOnFail`.
- No production file changed.
