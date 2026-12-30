<!-- TECH-REVIEW-REPORT -->
# Technical Review: Operation Tests Through `execute`

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 2 of 4, `suite-operation-tests/p1-review...suite-operation-tests/p2-review`
- **Date**: 2026-12-30
- **Verdict**: NEEDS ATTENTION as built; the in-scope findings are fixed (c2c37a9)
- **Findings**: 0 critical, 3 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | WARNING |
| Correctness | PASS |
| Conventions | PASS |

## Change checks

`change-checks` passed on the phase PR #174 (28 files, `bc49e47..2aee82b`) and on the review PR
#175 (2 files, `2aee82b..5955ec2`). Neither log has a `LOOK` line.

## Findings

Security and correctness/conventions found nothing in the diff. The findings below are about tests
and the recorder. No production code changed in this phase.

### F1 — A refused write reported as success passes every test

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Tests
- **Location**: nodes/NextcloudNews/resources/feed/delete.ts:15
- **Detail**: `unwrapResult(` — ignoring the failed result at any of the 8 write call sites (feed delete/move/rename/markRead, folder delete/rename, item markAction/markMultiple) leaves the News tests green.
- **Fix**: A table of write operations that queues a 403 and asserts the error item.
- **Decision**: DEFERRED to #173 (profile S2): the plan leaves error paths per operation out of scope. The News cases are listed in a comment there.

### F2 — The 403/404 message mapping is untested

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudNews/shared/httpStatus.ts:33
- **Detail**: `if (statusCode === 403 || statusCode === 404) {` — disabling it leaves the whole suite green.
- **Fix**: Assert the message for a 403 and a 404 in the F1 table.
- **Decision**: DEFERRED to #173 (profile S2), same reason as F1.

### F3 — Feed Get Many could limit before filtering unnoticed

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudNews/test/NextcloudNews.operations.test.ts (feed get many)
- **Detail**: Every filtered item used `limit: 5` against two feeds, so applying the limit before the folder filter passed.
- **Fix**: Add an item filtering on the second folder with `limit: 1`.
- **Decision**: FIXED (c2c37a9)

### F4 — The picker test repeated the production fallback

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudNews/test/NextcloudNews.operations.test.ts (getFeeds)
- **Detail**: The expected name was `feed.title || feed.url || String(feed.id)`, and no title was empty, so dropping the fallback passed.
- **Fix**: Expect `feed.title`; add an untitled feed that must be named by its URL.
- **Decision**: FIXED (c2c37a9), profile Q1

### F5 — Input trimming and blank-input guards are untested

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudNews/resources/feed/create.ts:28
- **Detail**: Removing `url: feedUrl.trim()` or the blank-name checks leaves the tests green.
- **Fix**: Pad a feed URL in the create test; add blank-input cases with the error paths.
- **Decision**: FIXED (c2c37a9) for the trim, profile Q2. The blank-input guards are error paths and are listed on #173.

### F6 — Only a PNG favicon was exercised

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudNews/resources/feed/favicon.ts:70
- **Detail**: Hard-coding `image/png` passed.
- **Fix**: Return a JPEG signature for the second favicon item.
- **Decision**: FIXED (c2c37a9), profile Q2. GIF, WEBP, SVG and ICO detection stay untested.

### F7 — The recorder writes a JSON reply before parsing it

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: test/e2e/record-replies.e2e.test.ts (`record()`)
- **Detail**: A 2xx reply that is not JSON fails the run but still leaves the file in the uploaded artifact.
- **Fix**: Parse before writing.
- **Decision**: SKIPPED: predates this phase, and the run fails, so the artifact is not used.

## Checks

On c2c37a9, run locally: `npm test` 668 passed, 6 skipped; `npm run lint` 0 errors (5 warnings in
`NextcloudNewsTrigger`); `npm run lint:safety` and `npm run build` pass. The faults behind F3, F4,
F5 (trim) and F6 were each injected on a temporary copy and each fails one test.

The deleted tests lose no coverage that matters. The one combination no longer asserted through a
node, folder and feed filter set together, is still unit-tested in `resolveNewsItemsListScope`.
The `#123` skip fails on current code when unskipped, as its comment says. The live recorder and
e2e suite were not run by this review.
