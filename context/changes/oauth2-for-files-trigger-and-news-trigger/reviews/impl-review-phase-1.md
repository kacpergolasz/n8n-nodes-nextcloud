<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: OAuth2 for Files Trigger and News Trigger

- **Plan**: context/changes/oauth2-for-files-trigger-and-news-trigger/plan.md
- **Scope**: Phase 1 of 1
- **Date**: 2026-12-31
- **Verdict**: NEEDS ATTENTION as built; F1–F3 fixed, F4 deferred
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension | Verdict (as built) |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Architecture | PASS |
| Success Criteria | WARNING |

All six planned changes are in the diff and match their intent. The plan's Design Pattern is "none", so there are no `D` rows. The drift check was done by the reviewing session itself, without a sub-agent.

## Success criteria

Run locally on this branch before the fixes (no production code changed afterwards):

| Check | Result |
|---|---|
| `npx vitest run nodes/NextcloudFilesTrigger nodes/NextcloudNewsTrigger nodes/NextcloudFiles nodes/NextcloudCalendar` | 30 files, 498 passed, 2 skipped |
| `npm test` (repeated after the fixes) | 59 files, 766 passed, 7 skipped |
| `npm run lint` | 0 errors, 5 warnings in NextcloudNewsTrigger |
| `npm run lint:safety` | 0 errors, the same 5 warnings |
| `npm run build` | passed |
| CI `e2e` on the fixed tests (`fix` commit) | 72 passed, 4 skipped; both trigger suites ran |

There are no manual steps.

## Findings

### F1 — Trigger e2e tests passed only with a non-default n8n setting

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria (also Scope Discipline: `compose.yml` was not in the plan)
- **Location**: test/e2e/compose.yml:36
- **Detail**: The stack set `N8N_POLLER_DURABLE_CURSORS_ENABLED=false`. n8n 3.5.6 turns durable cursors on by default and deprecates the opt-out. So the live proof for criterion 1.6 did not cover the configuration users run. With the default, the activation poll persists nothing when it emits nothing, and a single change made right after publication is absorbed by the first scheduled tick's seed.
- **Fix**: Remove the override. Keep making changes (a new file, or a new feed, every 20 s) until the trigger runs, and check that every emitted item is one of them.
  - Strength: Tests the default n8n behaviour, waits on a real condition (profile Q3).
  - Tradeoff: The test cannot pin the exact number of emitted items.
  - Confidence: HIGH — both suites passed in CI with the default settings.
  - Blind spot: None significant.
- **Decision**: FIXED

### F2 — Changelog claims trigger coverage that does not exist

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: CHANGELOG.md:13
- **Detail**: The entry said the triggers have live "Basic Auth regression" and "authentication failure" leak checks. The trigger suites run OAuth2 only, with a leak check on a successful execution.
- **Fix**: Give the trigger coverage its own line that states what the suites do.
- **Decision**: FIXED

### F3 — Progress rows cite a commit that is not on the branch

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/changes/oauth2-for-files-trigger-and-news-trigger/plan.md, Progress 1.1–1.5
- **Detail**: The rows cite `3ed3395`, the commit before the rebase. The branch has it as `054206c`.
- **Fix**: Cite `054206c` (profile P2).
- **Decision**: FIXED

### F4 — A change made between activation and the first scheduled poll is never emitted

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudFilesTrigger/pollDirectory.ts, nodes/NextcloudNewsTrigger/pollNews.ts (seeding)
- **Detail**: Follows from the n8n behaviour in F1. The window is at most one poll interval and applies to Basic Auth too. Phase 1 did not cause it, and the plan excludes poll behaviour changes.
- **Fix**: Follow-up issue (profile S2).
- **Decision**: DEFERRED — #211
