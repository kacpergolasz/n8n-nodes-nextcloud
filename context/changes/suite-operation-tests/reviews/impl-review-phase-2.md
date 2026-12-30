<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Operation Tests Through `execute`

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 2 of 4
- **Date**: 2026-12-30
- **Reviewed**: `suite-operation-tests/p1-review...suite-operation-tests/p2` (2aee82b)
- **Verdict**: NEEDS ATTENTION (as built; F1–F3 are fixed)
- **Findings**: 0 critical, 3 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | FAIL |
| Scope Discipline | WARNING |
| Architecture | PASS |
| Success Criteria | PASS |

Design: D1 is MET (no `vi.mock`/`vi.spyOn` in `NextcloudNews.operations.test.ts`).

## Checks on the phase as built

- `npm test`: 667 passed, 6 skipped. `npm run lint`: 0 errors (5 warnings in `NextcloudNewsTrigger`). `npm run lint:safety`, `npm run build`: pass.
- 2.6: the News files in the `reply-fixtures` artifact of run 52760306645 (head 97a7038) match the committed ones. Only Deck timestamps and ETags differ, and those were rightly not committed.
- The `#123` test, unskipped, fails with the issue's symptom (expected 3, received 1).

## Method

Faults were injected one at a time into the News production code, running the News operations test each time: every per-item parameter read moved to item 0, `pairedItem` pinned to 0, and changes to URLs, methods, headers, bodies and output fields. The five faults listed in the plan are each caught.

With the fixes, these still survive and are not findings:

- `folderToJson` returning only `id` and `name`: the folder schema has no other field.
- A wrong base URL in `newsApiBase`: this node does not use it (the trigger's legacy helper does).
- Folder rename ignoring a folder in the reply: News 35.0.4 replies `[]`.
- Lower-casing the feed URL, truncating a folder name, dropping the URL fallback of a picker name: the recorded data is lower-case, short and titled.

## Findings

### F1 — Expected outputs come from the production schemas

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudNews/test/NextcloudNews.operations.test.ts:112
- **Detail**: The plan asks each test to assert every output item. The expected folders, feeds and items were built with `newsFolderSchema`, `newsFeedSchema` and `newsItemSchema`, so the test expected whatever those returned. Removing `body`, `url` or `starred` from the item schema, `added` or `link` from the feed schema, or rewriting the folder name all passed (profile Q1).
- **Fix**: Build the expected entities from the recorded replies, naming the keys the node drops (`opened`, `feeds`, `items`, `maxUnreadAge`).
- **Decision**: FIXED. The six schema faults now fail. If a re-recording brings a new field that the node strips, add it to those names.

### F2 — Feed Get Many did not notice `limit` read at item 0

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudNews/test/NextcloudNews.operations.test.ts:304
- **Detail**: The desired end state says a wrong item index fails at least one test. The only item whose `limit` cut the list used the same value as item 0 (1), so `getNodeParameter('limit', 0, …)` in `resources/feed/getAll.ts` passed.
- **Fix**: Give item 0 a different `limit` from the item that is cut.
- **Decision**: FIXED. Item 0 is now the folder-filtered one (`limit: 5`) and `returnAll: true` moved to item 1. Both the `limit` fault and a hard-coded `returnAll: false` fail.

### F3 — #123 had no comment pointing at its skipped test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: N/A (issue #123)
- **Detail**: The plan's *Known-bug cases* rule: each phase PR comments on each bug issue it touches with the test file and test name, because a skipped test does not fail when the fix lands. Phase 2 added the `#123` test and posted nothing.
- **Fix**: Post the comment.
- **Decision**: FIXED ([comment](https://github.com/kacpergolasz/n8n-nodes-nextcloud/issues/123#issuecomment-8222982000)).

### F4 — Four `itemGetAll` tests removed that the plan does not list

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: nodes/NextcloudNews/test/itemGetAll.test.ts
- **Detail**: Plan Phase 2 §3 names the cases to delete. The phase also deleted four `itemGetAll` cases that did check the request URL. Their coverage remains: the operations test asserts the URL for every scope, and the `resolveNewsItemsListScope` tests cover feed-over-folder precedence (checked by injecting a precedence fault).
- **Fix**: None needed.
- **Decision**: SKIPPED. No coverage was lost.

## Outside this phase

The Deck operations test (phase 1) has the same weakness as F1. It is filed as #176 (profile S2) and not changed here.
