<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: OAuth2 for Files, Deck and News

- **Plan**: context/changes/oauth2-for-files-deck-and-news/plan.md
- **Scope**: Phase 4 of 4 (8ae52b1, 831ada8; diff `p3-review...p4`)
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Checks

- Independent review ran on a host without Node, so build/lint/unit tests could not be re-run locally. CI on PR #105 is green: `build` pass, `e2e` pass (label `e2e`, run 50623527224). CI on review PR #106: `build` pass.
- Diff read in full: `files-oauth2`, `deck-oauth2`, `news-oauth2` and `suiteBearerProbe` e2e specs cover Files, Deck and News under OAuth2, Basic Auth regression for each, and a revoked-token failure with leak checks (client secret, access and refresh token) against body and execution data. `globalSetup.ts` installs deck and news (from Phase 1).
- No `.strict()` is left in the Deck or News inbound schemas; every Deck resource that returns an entity goes through `toNodeJson`.

## Findings

### F1 — Unplanned production changes inside the verification phase

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: nodes/NextcloudDeck/repositories/*.ts, nodes/NextcloudNews/GenericFunctions.ts:120
- **Detail**: The plan lists only e2e, README, CHANGELOG, roadmap changes. The live run exposed two real defects (Deck `.strict()` response schemas rejecting new server fields; News missing `OCS-APIRequest: true` so Bearer fails Nextcloud's CORS middleware). The plan itself says to record and stop an app's rollout if Bearer fails. The fixes are small, tested (unit tests added), match Q6 (tolerant inbound), documented in CHANGELOG and the PR body. Benign and justified.
- **Fix**: None needed; the PR body and CHANGELOG already record them.
- **Decision**: SKIPPED — justified drift, documented.

### F2 — Progress row 4.4 checked without a note

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/changes/oauth2-for-files-deck-and-news/plan.md (Progress 4.4)
- **Detail**: Row 4.4 is conditional ("only if the app store was unreachable"). It was ticked with only a commit SHA, which reads as if a manual smoke ran. It did not need to: the e2e stack installed Deck and News.
- **Fix**: Annotate the row as n/a.
- **Decision**: FIXED — row now reads "n/a: app store reachable, Deck and News covered by the e2e suite (831ada8)".

### F3 — Roadmap status of S-15 and the leak check scope

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/foundation/roadmap.md; test/e2e/*-oauth2.e2e.test.ts
- **Detail**: S-15 is listed as `proposed` although implemented (same convention as the other rows; archive step updates it). The authentication-failure leak check runs for Files only; Deck and News share the same request/scrub path, so this satisfies the plan's single failure case.
- **Fix**: None.
- **Decision**: SKIPPED — consistent with roadmap convention; plan asks for one failure check.
