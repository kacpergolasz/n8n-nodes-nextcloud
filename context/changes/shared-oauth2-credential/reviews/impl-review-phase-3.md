<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Shared Nextcloud OAuth2 Credential (Proven on Calendar)

- **Plan**: context/changes/shared-oauth2-credential/plan.md
- **Scope**: Phase 3 of 3 (`git diff shared-oauth2-credential/p2-review...shared-oauth2-credential/p3`)
- **Date**: 2026-12-18
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS (manual rows pending, as planned) |

## Findings

### F1 — Hidden-default `$self["baseUrl"]` interpolation still unproven

- **Severity**: OBSERVATION
- **Impact**: LOW
- **Dimension**: Success Criteria
- **Location**: credentials/NextcloudOAuth2Api.credentials.ts (authUrl, accessTokenUrl defaults)
- **Detail**: The plan names this as "the one assumption to confirm in Phase 3", with a fallback of plain user-editable fields. Phase 3 is manual-only and rows 3.2-3.6 are unchecked, so the assumption is untested. The pattern is n8n-idiomatic (hidden defaults inside the credential), so there is no defect to fix now.
- **Fix**: None. Kacper's manual row 3.2 settles it. If consent fails, use the plan's fallback.
- **Decision**: SKIPPED — nothing to change before the live run; covered by manual row 3.2.

## Notes

- The phase diff is one line: Progress row 3.1 flipped to `[x]` with commit `3c91066`. That SHA exists and is on the stack. The plan requires no code in this phase. Nothing is missing or out of scope. The credential file is unchanged since the phase 2 review.
- Independent check of Phase 2 code relevant to Phase 3 (credential: `extends oAuth2Api`, grantType `authorizationCode`, empty scope, `authentication: body`, endpoint paths) matches the plan's Contract.
- Local build/lint/test could not be re-run in this review session: no Node runtime is installed, and Docker is not accessible. The phase diff touches only a markdown file, so CI on #75 and #76 (`npm ci`, lint, build per `.github/workflows`) is the check. Result recorded in the PR body.
- Manual rows 2.6 and 3.2-3.6 stay unchecked; no automated substitute exists (needs a live Nextcloud and browser consent). They are listed in #75 for Kacper.
