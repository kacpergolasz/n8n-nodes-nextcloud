<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: OAuth2 for Files, Deck and News

- **Plan**: context/changes/oauth2-for-files-deck-and-news/plan.md
- **Scope**: Phases 1-4 of 4 (`git diff main...HEAD`)
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS (two unplanned, justified, documented fixes) |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Checks

Run locally on this branch (Node 24): `npm ci`, `npm run lint` (0 errors; 5 warnings, all in the untouched `NextcloudNewsTrigger.node.ts`, present on `main`), `npm run lint:safety`, `npm test` (36 files, 362 tests passed), `npm run build` (successful). Progress: 20/20 rows checked; 4.4 annotated n/a.

## Findings

### F1 — Failure-path leak check runs for Files only

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: test/e2e/files-oauth2.e2e.test.ts (revoked-token group)
- **Detail**: Deck and News e2e specs check outputs for leaked tokens on success, and the authentication-failure leak check exists for Files. Deck and News error boundaries use the same `toScrubSecretsInput` path and have unit tests with fixture tokens (`authWiring.test.ts`). The plan asks for one failure case.
- **Fix**: None.
- **Decision**: SKIPPED — meets the plan; unit tests cover Deck and News scrubbing.

### F2 — Unplanned production fixes found by the live run

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: nodes/NextcloudDeck/repositories/*.ts, nodes/NextcloudNews/GenericFunctions.ts:120
- **Detail**: Deck inbound schemas lost `.strict()` (profile Q6) and News requests now send `OCS-APIRequest: true`, required for Bearer to pass Nextcloud's CORS middleware. Both have unit tests, are in CHANGELOG and were accepted in the Phase 4 review. The header also goes out on Basic Auth requests, which Nextcloud accepts.
- **Fix**: None.
- **Decision**: SKIPPED — justified, documented.

### F3 — Phase 4 review named a spec file that does not exist

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: reviews/impl-review-phase-4.md
- **Detail**: The report refers to `suiteOauth2.e2e.test.ts`; the specs are `files-oauth2`, `deck-oauth2`, `news-oauth2` and `suiteBearerProbe`.
- **Fix**: Correct the file names in the report.
- **Decision**: FIXED — report text corrected.
