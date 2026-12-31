<!-- TECH-REVIEW-REPORT -->
# Technical Review: Card Move False Failure Implementation Plan

- **Plan**: context/changes/deck-move-false-failure/plan.md
- **Scope**: Phase 1 of 2 (`main...deck-move-false-failure/p1-review`)
- **Date**: 2026-12-30
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | PASS |
| Correctness | PASS |
| Conventions | PASS |

## Change checks

The `change-checks` job passed on both PRs with no `LOOK` lines: PR #181 (`0f05b93..d97fe85`, 8 files) and PR #182 (`d97fe85..f03d978`, 4 files).

## Findings

### F1 — Move's failure path has no node-level test

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudDeck/test/cardMove.test.ts:89
- **Detail**: Only the success path ran through the node. With `move.ts` changed to ignore the `reorderCard` result, the Deck tests still passed, so a rejected or unread reply could have returned `moved: true` unnoticed.
- **Fix**: Add a case where the reply is an HTML page and assert that `execute` rejects after one PUT.
- **Decision**: FIXED in f62dccd (profile rule Q2). The new test fails when the unwrap is removed from `move.ts`.

### F2 — "Reply was not JSON" is imprecise on two edge paths

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/shared/apiResult.ts:41
- **Detail**: `deleteShare` passes the already-parsed `ocs.data`, so a string there would be called "not JSON". A WebDAV DELETE, MOVE or COPY that answered with a text body (for example a 207 Multi-Status) would get the same message. Both were rejected before this change too.
- **Fix**: Word the message neutrally.
- **Decision**: SKIPPED: neither path has been observed, and the message is right for the proxy or login page it is written for.
