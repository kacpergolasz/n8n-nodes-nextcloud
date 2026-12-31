<!-- TECH-REVIEW-REPORT -->
# Technical Review: OAuth2 for Files Trigger and News Trigger

- **Plan**: context/changes/oauth2-for-files-trigger-and-news-trigger/plan.md
- **Scope**: Phase 1 of 1, with the plan review's fixes
- **Date**: 2026-12-31
- **Verdict**: REJECTED as built (Tests); F1–F3 fixed in 00a6729
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension | Verdict (as built) |
|-----------|---------|
| Security | WARNING |
| Tests | FAIL |
| Correctness | PASS |
| Conventions | PASS |

Security, tests and correctness/conventions were each reviewed by a separate sub-agent.

## Change checks

- Review PR #206: OK before this review's fixes. After them, one LOOK line: `nodes/NextcloudNewsTrigger/test/authWiring.test.ts` also passes on the old code. Correct: its new cases cover scrubbing and the bootstrap guard, which the News code already had. Each fails when that code is removed. The production fix is covered by the Files Trigger cache tests, which fail on the old code.
- Phase PR #205: one LOOK line, "these changed tests also pass on the old code". Answer, per file:

| File | Why passing on old code is correct |
|---|---|
| NextcloudDeck/test/GenericFunctions.test.ts, deck.client.test.ts | Mocks gain `getInputData` so they read as execute contexts |
| NextcloudFiles/test/files.client.test.ts | Same mock adaptation |
| NextcloudNews/test/itemGetAll.test.ts, news.client.test.ts | Same mock adaptation |
| NextcloudFiles/test/authWiring.test.ts, NextcloudNews/test/authWiring.test.ts | Mock adaptation; the compatibility case also passes on old code through a coercion (F5) |
| NextcloudNewsTrigger/test/NextcloudNewsTrigger.poll.test.ts | New OAuth2 scrub tests of behaviour the old code already had; they fail if scrubbing is removed |

## Checks after the fixes

| Check | Result |
|---|---|
| `npm test` | 59 files, 773 passed, 7 skipped |
| `npm run lint`, `npm run lint:safety` | 0 errors, 5 warnings in NextcloudNewsTrigger |
| `npm run build` | passed |

## Findings

### F1 — Folder picker cache is not tied to the secret

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Security
- **Location**: nodes/NextcloudFiles/GenericFunctions.ts (`buildPathListSearchCacheKey`)
- **Detail**: Input: a pagination token of 1 or more, with a credential holding another user's server URL and username and any secret. Path: the cache key had no secret, and a cache hit sends no request. Result: that user's folder names, if their picker had filled the cache in the same n8n process. The flaw predates this change (Files action and Files Trigger pickers); OAuth2 added a second way in.
- **Fix**: Add a SHA-256 hash of the app password or access token to the key (profile X1, X4).
- **Decision**: FIXED — attack test for both auth modes; both fail on the old key.

### F2 — Picker error scrubbing under OAuth2 had no test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFilesTrigger/listSearch/getFolders.ts, nodes/NextcloudNewsTrigger/listSearch/getFolders.ts and getFeeds.ts
- **Detail**: Dropping the secrets argument from any of the three scrub calls left the suite green, so a token leaking into a picker error would go unnoticed. The code itself was correct.
- **Fix**: One OAuth2 error-reply case per picker.
- **Decision**: FIXED — each of the three mutations now fails a test.

### F3 — Poll bootstrap guard for an unloadable credential had no test

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFilesTrigger/pollDirectory.ts, nodes/NextcloudNewsTrigger/pollNews.ts
- **Detail**: Removing the try/catch around the credential load in the error scrubber left all tests green.
- **Fix**: One case per trigger where `getCredentials` rejects (profile Q2).
- **Decision**: FIXED

### F4 — A token refreshed during a request is not in the redaction list

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Security
- **Location**: nodes/NextcloudFilesTrigger/pollDirectory.ts, nodes/NextcloudNewsTrigger/pollNews.ts (listing `scrubError`)
- **Detail**: The scrubber uses the tokens read before the request. `Bearer <token>` is still redacted by pattern; only a bare new token echoed by the server would pass, and no realistic reply that does so was shown.
- **Fix**: Re-read credentials inside the scrubber.
- **Decision**: SKIPPED — no realistic path, and it needs an async scrubber.

### F5 — Compatibility and default-routing cases do not pin the call signature

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFiles/test/authWiring.test.ts, nodes/NextcloudNews/test/authWiring.test.ts, the `undefined` rows of the trigger routing tests
- **Detail**: These cases pass with either parameter signature.
- **Fix**: Assert the call arguments.
- **Decision**: SKIPPED — the shared unit test in nodes/shared/test/nextcloudCredentials.test.ts fails on a wrong signature.

### F6 — A failed publication in e2e is reported only after the timeout

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: test/e2e/oauth2.ts (`waitFor` callback)
- **Detail**: `waitFor` catches the throw and keeps polling. The test still fails, with the message kept.
- **Fix**: Throw outside the callback.
- **Decision**: SKIPPED — slower failure only.
