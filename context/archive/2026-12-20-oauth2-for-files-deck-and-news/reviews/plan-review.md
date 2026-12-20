<!-- PLAN-REVIEW-REPORT -->
# Plan Review: OAuth2 for Files, Deck and News

- **Plan**: context/changes/oauth2-for-files-deck-and-news/plan.md
- **Mode**: Deep
- **Date**: 2026-12-20
- **Verdict**: SOUND (after fixes)
- **Findings**: 1 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding

9/9 paths ✓, 8/8 symbols ✓ (`getNextcloudCredentials`, `toScrubSecretsInput`, `buildPathListSearchCacheKey`, `DeckClient.fromN8nContext`, `newsRequest`, …), brief↔plan ✓

## Findings

### F1 — Phase blocks carry a Manual Verification bullet with no Progress step

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phases 1-3, Success Criteria
- **Detail**: Each of phases 1-3 listed "None: live proof is automated in Phase 4." under Manual Verification, but Progress has no matching step; `/10x-implement` parses these 1:1.
- **Fix**: Remove the empty Manual Verification sections from phases 1-3.
- **Decision**: FIXED — sections removed.

### F2 — Bearer on Deck/News REST is only learned in the last phase

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phases 2-4, Critical Implementation Details
- **Detail**: The plan's one real unknown (does Bearer work on Deck/News endpoints) is settled in Phase 4, after both selectors are built. Also, Docker is not available to the agent session (`permission denied` on the socket) and `e2e.yml` only runs on PRs labelled `e2e`, so "E2E passes locally with Docker" could not be checked by the agent.
- **Fix**: Add a small Bearer probe to Phase 1 (new step 1.6) and run e2e through the `e2e`-labelled PR workflow (4.3 reworded).
  - Strength: Fails fast before Phases 2 and 3; uses an existing workflow.
  - Tradeoff: Phase 1 grows by one e2e spec and app install in the harness.
  - Confidence: HIGH — `e2e.yml` already supports the label trigger.
  - Blind spot: App-store reachability from the CI runner.
- **Decision**: FIXED — Phase 1 item 5, step 1.6, 4.3 reworded.

### F3 — `nextcloudRequest` contract ambiguous about where the credential name comes from

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1, change 2
- **Detail**: "read from the credential bag or resolved from the node parameter" leaves the implementer a guess. Callers pass only `context` (e.g. `resources/file/delete.ts:14`), so the bag is not available.
- **Fix**: Resolve from the `authentication` parameter via `resolveCredentialName`, as Calendar does.
- **Decision**: FIXED — contract pinned.

### F4 — Triggers follow-up not yet an issue

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Lean Execution
- **Location**: What We're NOT Doing
- **Detail**: Triggers are deliberately excluded; the exclusion needs a tracked issue.
- **Fix**: Open a follow-up issue.
- **Decision**: DEFERRED — #87.
