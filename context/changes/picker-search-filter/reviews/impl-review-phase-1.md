<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Picker search filter

- **Plan**: context/changes/picker-search-filter/plan.md
- **Scope**: Phase 1 of 1
- **Date**: 2026-12-31
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning (fixed), 0 observations

## Verdicts

Verdicts describe the phase as submitted; F1 is fixed on this branch.

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Architecture | PASS |
| Success Criteria | PASS |

## Checked

- All five planned changes match: the helper's contract, the seven `listSearch` methods (`getStacks` still empty without a board, both `getFeeds` still narrow by folder first), the harness `filter` input, the tests, the CHANGELOG line.
- Every picker marked `searchable` is one of these seven or one of the two Files pickers the plan excludes.
- "Not doing" list respected. Design pattern: none planned, none added.
- Passing no typed text to the helper in all seven methods fails 14 tests: the match and no-match case of each.
- Automated: `npm test` (767 passed, 7 skipped, no type errors), `npm run lint` and `npm run lint:safety` (0 errors, 5 warnings in NextcloudNewsTrigger.node.ts), `npm run build` (passed).
- Manual: the plan has none.

## Findings

### F1 — Folder-plus-text tests pass with the folder ignored

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudNewsTrigger/test/NextcloudNewsTrigger.listSearch.test.ts, nodes/NextcloudNews/test/NextcloudNews.operations.test.ts (`getFeeds combines the selected folder with the typed text`)
- **Detail**: The plan asks for a case combining a selected folder with typed text. The fixture holds one feed per folder and the text "feed one" matched only the feed already in folder one, so both cases passed with `loadFeeds(this, undefined)`. For News Trigger no other test covered folder narrowing.
- **Fix**: Filter with text that matches both recorded feeds, and add a second, differently named feed to folder one.
- **Decision**: FIXED (ae87214). Both cases now fail when the folder is ignored and when the text is ignored.
