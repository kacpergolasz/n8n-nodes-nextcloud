<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Card Move False Failure

- **Plan**: `context/changes/deck-move-false-failure/plan.md`
- **Scope**: All phases (1–2 of 2), `git diff main...deck-move-false-failure/review`
- **Date**: 2026-12-31
- **Verdict**: APPROVED (after fixes)
- **Findings**: 0 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Architecture | WARNING → PASS after F2 |
| Success Criteria | WARNING → PASS after F1 |

## Context

The stack was 46 commits behind `main`. It was rebased onto `main` @ 4a4002a before this review.
One conflict came up in `nodes/NextcloudDeck/test/DeckCard.repository.test.ts`: `main`
(c556c6f, suite-operation-tests) had moved the repository-level `reorderCard`/`getCard` tests
into an execute harness. Kept `main`'s removal of `getCard` and Phase 1's card-list `reorderCard`
test. The resolution is explained in a comment on PR #181.

`main` also added a recorded live reorder reply (`test/fixtures/replies/deck/card.reorder.json`,
Nextcloud 35.0.4): a JSON list of cards. It confirms the cause found in the plan.

## Plan adherence (all phases)

| Planned change | Verdict |
|---|---|
| `parseEmpty` accepts any JSON body, string → "not JSON, may have been applied" error without the body (`nodes/shared/apiResult.ts`) | MATCH |
| `apiResult.test.ts` cases (non-empty array, boolean, number, string message) | MATCH |
| `reorderCard` doc comment + card-list unit test | MATCH |
| Move through the node with a card-list reply | MATCH: moved into `main`'s harness (F2) |
| Deck API notes (reorder returns a card list) | MATCH |
| e2e: raw Deck replies checked by `parseEmpty` (bodies normalised like the clients), Move through n8n, card read back in the destination stack | MATCH |
| e2e README row | MATCH |
| Out of scope (Move output, `parseEmpty` rename, ACL e2e, retries) | Respected |

Design pattern (`none`, existing Repository pattern):
- **D1** MET: `reorderCard` returns `parseEmpty(...)` (`DeckCard.repository.ts:257-261`), and no reorder-specific schema exists.
- **D2** MET: `apiResult.test.ts` "accepts a non-empty array body".
- **D3** MET: `apiResult.test.ts` "rejects a string body with a readable message that does not echo it".
- **D4** MET: `NextcloudDeck.operations.test.ts`, the two `(#118)` cases. Both fail when `apiResult.ts` is reset to `main`'s version (checked).

Issue #118 "Done when":
1. Move succeeds on a non-empty card list: unit, execute (recorded live reply) and live e2e.
2. Realistic unit test and live e2e for Move: done.
3. Other writes checked: source audit in the plan, plus the e2e recording of every body-discarding Deck card/stack/board write through `parseEmpty`.

## Success criteria

Progress 1.1–1.9 and 2.1–2.3 are all `[x]` with SHAs. Re-run on the review branch after the
rebase: `npm test` (57 files, 740 passed, 7 skipped, no type errors), `npm run lint`,
`npm run lint:safety` and `npm run build` all pass. CI results are in the PR.

## Findings

### F1 — `main`'s `TODO(#118)` Move test still skipped

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: `nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts` (the `(#118)` case and the "Runs while #118 is open" case)
- **Detail**: `main` added `it.skip('card move PUTs reorder and returns moved ids (#118)')` with "unskip when #118 is fixed", plus an interim test that only checks requests under `continueOnFail`. After the rebase the fix is in, but the real-reply case stayed skipped and the interim test's comment was wrong.
- **Fix**: Unskip the `(#118)` case on the recorded reply, and remove the interim case it replaces.
- **Decision**: FIXED

### F2 — `cardMove.test.ts` duplicates `main`'s execute harness

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architecture
- **Location**: `nodes/NextcloudDeck/test/cardMove.test.ts`
- **Detail**: Phase 1 built its own execute context because no harness existed yet. `main` now tests every Deck operation through `nodes/shared/test/executeHarness.ts`, with recorded replies. Keeping a second hand-made context for one operation is pattern proliferation (profile A1).
- **Fix**: Move the non-JSON failure case into `NextcloudDeck.operations.test.ts`. The happy path is the unskipped `(#118)` case from F1. Delete `cardMove.test.ts` and add a note to the plan (P2).
- **Decision**: FIXED

### F3 — Extra blank line left by the conflict resolution

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `nodes/NextcloudDeck/test/DeckCard.repository.test.ts` (end of file)
- **Detail**: The restack resolution left a trailing blank line, which prettier flags.
- **Fix**: `prettier --write` on the file.
- **Decision**: FIXED
