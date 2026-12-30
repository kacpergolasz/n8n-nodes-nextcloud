<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Operation Tests Through `execute`

- **Plan**: `context/changes/suite-operation-tests/plan.md`
- **Scope**: Full plan, phases 1–4 (`origin/main...suite-operation-tests/review`: 44 commits,
  95 files)
- **Date**: 2026-12-30
- **Verdict**: APPROVED (2 warnings, both fixed on this branch)
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING (F2, fixed) |
| Scope Discipline | WARNING (F1, fixed) |
| Architecture | PASS |
| Success Criteria | PASS |

## Evidence

- **Plan drift.** One sub-agent checked every planned change against the final code.
  - **Operations.** Every operation in Desired End State runs through `execute`, `poll` or
    listSearch, and each has a test with two or more items.
  - **Harness.** Its contract and full context surface match (`executeHarness.ts`).
  - **Tests deleted or kept.** The planned deletions are done, and the keep-list tests are
    still there.
  - **Production code.** None changed under `nodes/` outside `test/`.
  - **Fixtures.** Each carries a request/status/version header, and none was modified after
    it was committed.
- **Design rows.**
  - **D1 MET:** `grep -nE "vi\.(mock|spyOn)\(" nodes/*/test/*.operations.test.ts` finds
    nothing.
  - **D2 MET:** `npm run build`, then no `shared/test` path in `dist/`.
  - **D3 MET:** `harness.test.ts` has 14 tests: extra request :22, unconsumed reply :66,
    unknown parameter :76, `extractValue` :104, and poll/listSearch strictness :171 and :190.
- **Automated criteria, run here.**
  - `npm ci`, `npm test`, `npm run lint`, `npm run lint:safety` and `npm run build` all
    pass.
  - The suite reports 736 passed and 8 skipped.
- **Recording and fault checks** cannot run on the agent host. Each phase PR cites its
  `E2E` recording run and fault list:
  - #169: run 52753395955
  - #174: run 52760306645
  - #179: run 52769884218
  - #185: run 52779906028
- **Known bugs (Q2).** There are 8 `it.skip` cases, each with a `TODO(#…)`: #118, #119,
  #121, #122 ×3, #123, and #172 (deferred by the Phase 1 tech review). There is no
  `it.fails`. Each of the six issues has a comment pointing at its test. The #122 cases
  assert only that the item does not fail; the shape is left to #54.
- **Manual.** 1.9 ("Kacper agrees the Deck pattern is the template for new apps") is still
  `[ ]`. It is pending, not rubber-stamped, and goes to the PR's Manual checks.

## Findings

### F1 — Error-path tests exist for Files and Calendar but not Deck and News

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: `nodes/NextcloudFiles/test/NextcloudFiles.operations.test.ts:1303`,
  `nodes/NextcloudCalendar/test/NextcloudCalendar.operations.test.ts:818`
- **Detail**: The plan says per-operation error paths are out of scope. The Phase 3 and 4
  technical reviews added refused-operation cases for Files and Calendar. The Phase 1 and 2
  reviews deferred the same kind of finding for Deck and News to #173, citing that
  out-of-scope line. The plan no longer describes what was built, and #173 does not say
  which apps are already done.
- **Fix**: Record the Files and Calendar cases as an accepted addendum under *What We're NOT
  Doing*, and narrow #173 to Deck and News refused calls plus every app's input guards.
  Removing working tests would lose coverage for no gain.
- **Decision**: FIXED. Plan addendum on this branch, plus a comment on #173.

### F2 — "The template for new apps" had nothing behind it

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `plan-brief.md` Success Criteria; `nodes/shared/test/executeHarness.ts:415,446`
- **Detail**: The issue says "the result is the template for new apps", and the brief
  promises a new app can copy one test file and one fixture folder. No doc pointed at the
  pattern. A new app also needs its name added to the `loadReply` and `record()` unions,
  and recorder steps written, which nothing said.
- **Fix**: Add "Testing a new app" to `test/fixtures/replies/README.md`: the app union, the
  recorder and the CI dispatch, the operations-test rules, and the known-bug convention.
- **Decision**: FIXED. README section on this branch.

### F3 — Card Move output is asserted only in the skipped #118 test

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts:868,1016`
- **Detail**: The active move test runs with `continueOnFail` and checks the requests and
  `pairedItem` only. With the recorded reply, the move output today is the #118 error, so
  `{id, stackId, order, moved:true}` lives in the skipped case.
- **Fix**: None now. This follows from the Q2 decision; unskipping #118's test restores the
  check.
- **Decision**: SKIPPED. A consequence of the decided Q2 rule, not drift.

### F4 — The favicon recorder accepts any 2xx, not exactly 200

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `test/e2e/record-replies.e2e.test.ts:121`
- **Detail**: The plan says the recorder fails unless the reply is 200. It accepts 2xx and
  207, but still requires an `image/*` type and a non-empty body. The recorded fixture is
  200.
- **Fix**: None.
- **Decision**: SKIPPED. The body checks carry the plan's intent; no rule asks for more.

### F5 — The #121 and #123 skipped probes use one item

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `NextcloudCalendar.operations.test.ts:741`, `NextcloudNews.operations.test.ts:802`
- **Detail**: Both are bug probes. Get Many and item Get Many each also have active tests
  with two items, so the item-index rule is met.
- **Fix**: None.
- **Decision**: SKIPPED. The rule is met by the active tests.

### F6 — #172 is a known-bug skip the plan did not list

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: `NextcloudDeck.operations.test.ts:935`
- **Detail**: The Phase 1 tech review found #172 (a label's null `cardId` becomes 0) and
  deferred it. Its skipped test follows the Q2 convention, and #172 has the pointer comment.
- **Fix**: None.
- **Decision**: SKIPPED. Handled correctly by the phase review.
