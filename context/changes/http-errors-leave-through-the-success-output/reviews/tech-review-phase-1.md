<!-- TECH-REVIEW-REPORT -->
# Technical Review: HTTP errors leave through the error output

- **Plan**: context/changes/http-errors-leave-through-the-success-output/plan.md
- **Scope**: Phase 1 of 1
- **Date**: 2026-12-31
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | PASS |
| Correctness | PASS |
| Conventions | PASS |

## Change checks

`change-checks` reported OK on PR #202 (13 files) and PR #204 (2 files), with no `LOOK` lines.

## Findings

### F1 — Changelog ties the moved status code to the error output only

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: CHANGELOG.md:28
- **Detail**: The item shape also changes with plain **On Error → Continue**. A user of that mode could read the entry as not applying to them, and `$json.statusCode` would silently be undefined.
- **Fix**: Say the status code moved in both Continue modes, as the plan's Migration Notes do.
- **Decision**: FIXED (profile P2)

### F2 — An empty error message would leave through the success output

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/shared/errorOutputItem.ts:16
- **Detail**: n8n routes on a truthy `json.error`. Calendar, Deck and News have no fallback for an empty message.
- **Fix**: `error: message || 'Unknown error'` in the helper.
- **Decision**: SKIPPED — no path that produces an empty message was found.

### F3 — Without a status code, an input `details` field survives

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Security
- **Location**: nodes/shared/errorOutputItem.ts:17
- **Detail**: On the error output n8n merges the input item's `json` under the node's. A failure with no status code writes no `details`, so an input `details` stays and could be read as the server's.
- **Fix**: Always write `details`, empty when there is no status.
- **Decision**: SKIPPED — the plan's contract leaves `details` out without a status code, and no consumer of the stale value was found.

### F4 — The live test accepts any 4xx or 5xx status

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: test/e2e/error-output.e2e.test.ts:112
- **Detail**: A broken credential (401) or a server 500 would also pass, without exercising the missing resource.
- **Fix**: Assert an expected status per case.
- **Decision**: SKIPPED — the test proves routing, which holds for any status; unit tests pin the exact items.

## Checks

Run on the stack after rebasing it onto `main` (f5092e1), with the F1 fix.

| Check | Result |
|-------|--------|
| `npm test` | pass: 743 passed, 7 skipped |
| `npm run lint`, `npm run lint:safety` | pass: 0 errors, 5 warnings in `NextcloudNewsTrigger` |
| `npm run build` | pass |

The rebase had no conflicts. It changed the phase commit from 33050cd to 77517cd, so the plan's Progress rows now name the new commit.
