<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: HTTP errors leave through the error output

- **Plan**: context/changes/http-errors-leave-through-the-success-output/plan.md
- **Scope**: Phase 1 of 1
- **Date**: 2026-12-31
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 0 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Architecture | PASS |
| Success Criteria | PASS |

## Findings

None.

## Evidence

- **Planned changes**: all five match. Builder `nodes/shared/errorOutputItem.ts:10`; its callers
  `NextcloudCalendar.node.ts:155`, `NextcloudDeck.node.ts:202`, `NextcloudFiles.node.ts:203`,
  `NextcloudNews.node.ts:238`; exact-item unit tests in the four `*.operations.test.ts`
  (no-status case in Calendar); `test/e2e/error-output.e2e.test.ts`; one `CHANGELOG.md` entry.
- **D1**: MET. The four `continueOnFail()` branches in the action nodes only call the builder.
- **Out of scope**: the 404 message, error messages, the thrown `NodeApiError` and the triggers are unchanged;
  no `item.error` and no extra `statusCode` field.
- **Routing rule**: checked against `handleNodeErrorOutput` in n8n's `workflow-execute.ts`
  (default branch, 2026-12-31). The item's keys (`error`, `details`) satisfy it.

## Success criteria

| Check | Result |
|-------|--------|
| `npm test` | pass: 739 passed, 8 skipped |
| `npm run lint` | pass: 0 errors, 5 warnings in `NextcloudNewsTrigger` (not touched by the phase) |
| `npm run lint:safety` | pass: 0 errors, the same 5 warnings |
| `npm run build` | pass |
| `E2E` workflow on PR #202 (job 164027397799) | pass: the 4 `error-output` cases ran and passed |

No manual criteria.

## Branch age

The stack is 21 commits behind `origin/main`. The stack was not rebased, because this review was asked
to change the review branch only. In a throwaway worktree, merging `origin/main` into the review
head had no conflicts; `npm test` (743 passed, 7 skipped) and `npm run build` passed.
The live e2e test was not run on the merged tree.
