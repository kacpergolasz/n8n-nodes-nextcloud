<!-- TECH-REVIEW-REPORT -->
# Technical Review: Card Move False Failure

- **Plan**: context/changes/deck-move-false-failure/plan.md
- **Scope**: Phase 2 of 2
- **Date**: 2026-12-30
- **Verdict**: APPROVED
- **Findings**: 0 critical 0 warnings 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | PASS |
| Correctness | PASS |
| Conventions | PASS |

## Evidence

- Scope: `git diff deck-move-false-failure/p1-review...deck-move-false-failure/p2-review`
  (`action-responses.e2e.test.ts`, the e2e README, plan Progress, the plan review report).
- Three reviewers (security, tests, correctness and conventions), one sub-agent each.
- `change-checks` on #187 and #188: `## Change checks: OK`, no `LOOK` lines.
- Security: reply ids only reach the same test instance; no token or auth header reaches
  the logged reply bodies; no workflow or dependency change.
- Correctness: the reviewer type-checked `test/e2e/**`; no error in the reviewed file (one
  error in `calendar-oauth2.e2e.test.ts:136`, which this change does not touch).

## Findings

### F1 — Share delete `parseEmpty` check cannot fail

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: test/e2e/action-responses.e2e.test.ts (`bodyForParseEmpty`)
- **Detail**: A 2xx reply with no OCS envelope becomes `undefined`, which `parseEmpty`
  accepts. The plan review raised the same point (its F2).
- **Fix**: Unwrap with the production `unwrapOcsResponse`.
- **Decision**: SKIPPED — the node step "Share delete" runs the production unwrapping and
  the server read-back expects 404.

### F2 — `assignUser` reply is checked with a parser its write does not use

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: test/e2e/action-responses.e2e.test.ts (`deck card assign user`)
- **Detail**: `assignUser` uses `parseWith(…, deckCardAssignmentSchema)`, so the live reply
  is not checked against that schema.
- **Fix**: Check this reply with the assignment schema.
- **Decision**: SKIPPED — the call is here to set up `unassignUser`, and checking entity
  schemas live is outside this change ("Not changing `parseWith` users").

### F3 — README wording is wider than what is recorded

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Conventions
- **Location**: test/e2e/README.md:35
- **Detail**: "Deck body-discarding writes" does not include ACL update and delete.
- **Fix**: Name the exception in the row.
- **Decision**: SKIPPED — the plan records that ACL writes are not in the live e2e and why.

### F4 — Part 2 cleanup throws if its fixture was never built

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: test/e2e/action-responses.e2e.test.ts (Part 2 `afterAll`)
- **Detail**: If `beforeAll` fails before `deck` is set, `deck.boardId` adds a `TypeError`
  after the real error. It cannot turn a failure into a pass.
- **Fix**: `if (deck)` around the delete.
- **Decision**: SKIPPED — noise on an already failed run only.

### F5 — A half-built Deck fixture leaves its board behind

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: test/e2e/action-responses.e2e.test.ts (`createDeckFixture`)
- **Detail**: The board id is recorded for cleanup only after the whole fixture returns.
- **Fix**: Record the id as soon as the board exists.
- **Decision**: SKIPPED — CI's Nextcloud is thrown away after the run, and titles carry a
  run id.
