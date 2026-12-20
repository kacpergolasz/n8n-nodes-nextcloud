<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: OAuth2 for Files, Deck and News

- **Plan**: context/changes/oauth2-for-files-deck-and-news/plan.md
- **Scope**: Phase 1 of 4 (Files — authentication selector and OAuth2 routing)
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical 0 warnings 2 observations

Independent review of `oauth2-for-files-deck-and-news/plan...p1` (18 files); the earlier self-review was not consulted.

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

- Selector, gated credentials, `getCredentials` → `getNextcloudCredentials`, credential-name routing in `nextcloudRequest`, `credentialName` in the `getFolders` cache key, `toScrubSecretsInput` at the execute and picker error boundaries, shared scrubber re-export: all match the plan and mirror Calendar.
- No `'nextcloudApi'` literal remains in Files helpers; the two Files-trigger nodes keep Basic only and resolve through the `basicAuth` default (tested).
- Every Files request path (resources, OCS share, password-policy) goes through `nextcloudRequest`, so none bypasses the active credential.
- Tests call production helpers (Q1): selector shape, gating, routing for both modes, trigger compatibility, token/secret scrubbing, picker cache separation.
- Checks run locally (Node 24): `npm ci`, `npm run build` ✔, `npm run lint` (0 errors, 5 pre-existing trigger warnings), `npm run lint:safety` ✔, `npm test` 336/336 ✔. CI on PR #95: `build` pass, `e2e` pass (Bearer probe for Deck and News, Progress 1.6 backed by it). CI on review PR #96: `build` pass.
- `prettier --check .` flags 146 files repo-wide (docs, scripts); not a CI step, pre-existing, out of scope.

## Findings

### F1 — Unused optional `credentialName` parameter on `nextcloudRequest`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: nodes/NextcloudFiles/GenericFunctions.ts:182
- **Detail**: The plan has `nextcloudRequest` resolve the name from the node parameter. The extra trailing override has no production caller; only a test uses it. Harmless and consistent with Calendar's helper.
- **Fix**: None needed.
- **Decision**: SKIPPED — benign, matches the Calendar helper, removing it would churn a tested signature.

### F2 — Probe e2e spec hard-codes admin credentials

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: test/e2e/suiteBearerProbe.e2e.test.ts:17
- **Detail**: Fixture admin password is inline with an eslint-disable and justification. Same convention as the existing e2e suite; dev-only, not in published `dist`.
- **Fix**: None needed.
- **Decision**: SKIPPED — follows existing harness convention.
