<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Fix News feed pin-data factory (nextUpdateTime)

- **Plan**: context/changes/fix-ci-news-feed-fixture/plan.md
- **Scope**: Phase 1 of 1 (`ed6e090..1d3c71e` on main, originally PR #143)
- **Date**: 2026-12-29
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 1 observation

Independent review. The earlier placeholder was ignored. Before the review, the stack was rebased onto `origin/main` (0c534e1). PRs #133 (plan) and #143 (phase 1) were already merged, so `gh stack rebase` skipped them and the review branch now sits directly on main.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Evidence

- **Plan adherence**: `test/fixtures/pin-data/factories.ts:243` adds `nextUpdateTime: nextTimestamp()` as the last key after `pinned`, as the contract asks. `test/fixtures/pin-data/news/feed.json` gains only that one field. No other file outside `context/` changed, and the "not doing" list was respected: `NewsInterface.ts`, the repository schema, `Complete<T>`, the `satisfies` check and CI were left alone.
- **Hand-written fixture value**: the implementer had no node and wrote `1711620980` by hand. `npm run fixtures:pin` on node 24.23.0 now reproduces the committed fixtures byte for byte (`git status` clean afterwards). This confirms the plan's key-order claim: appending the key changes no earlier faker draw.
- **Type fit**: `nextTimestamp()` returns an int epoch-seconds value, which matches `nextUpdateTime?: number | null` (`nodes/NextcloudNews/NewsInterface.ts:27`) and the zod `z.number().nullish()` (`nodes/NextcloudNews/repositories/NewsFeed.repository.ts:18`).

## Success criteria (run locally on the rebased branch, node v24.23.0)

| Check | Result |
|---|---|
| `npm ci` | pass |
| `npm run lint` | pass |
| `npm run lint:safety` | pass |
| `npm test` | pass: 47 files, 445 tests |
| `npm run build` | pass |
| `npm run fixtures:pin && git diff --exit-code` | pass (no diff) |
| CI on PR #143 | `build` pass (e2e skipped by workflow) |

Progress rows 1.1–1.6 are all `[x]`, and each one is backed by the runs above. There are no Manual criteria in this phase.

## Findings

### F1 — Generated nextUpdateTime can precede `added`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: test/fixtures/pin-data/factories.ts:243
- **Detail**: `nextUpdateTime` is drawn independently from the same range as `added`. In the committed fixture it is 1711620980, which is before `added` (1726301771). A real "next scheduled update" would come after the feed was added. No test or node logic relates the two fields, and the plan's contract named `nextTimestamp()` explicitly.
- **Fix**: Derive it from `added` (e.g. `added + faker.number.int(...)`) if the fixture's realism ever matters.
- **Decision**: SKIPPED — OBSERVATION with no profile rule behind it. The values are pin-data samples for the n8n UI, and changing the draw would churn the fixture for no behavioural gain.
