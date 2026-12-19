<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Shared Nextcloud OAuth2 Credential (Proven on Calendar)

- **Plan**: context/changes/shared-oauth2-credential/plan.md
- **Scope**: Phase 2 of 3 (`master...shared-oauth2-credential/p2`, commit f16b6f7)
- **Date**: 2026-12-18
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Checks run (Node 24, lockfile install)

- `npm run lint`: 0 errors, 5 warnings (all in the News trigger, outside this phase)
- `npm run lint:safety`: pass
- `npm test`: 325 passed
- `npm run build`: success

## Summary

The auth selector and dual credentials on Calendar match the plan. Credential resolution goes through one choke point (`nodes/shared/nextcloudCredentials.ts`), and `nextcloudRequest` no longer hard-codes `nextcloudApi`. The scrubber now redacts access token, refresh token, client secret and `Bearer` blobs. It was moved to `nodes/shared/scrubSecrets.ts` and the per-app copies re-export it. This went beyond the plan's file list but is in line with the plan's "shared across the suite" intent.

Basic Auth behaviour is unchanged. `authWiring.test.ts` covers the selector, credential gating and credential-name selection for both modes, and the scrubber and credential parsing have tests too. The unchecked Progress row 2.6 is correctly left for manual verification. The README states that the OAuth2 end-to-end flow is untested, which is honest.

## Findings

### F1 — Progress rows cite commit SHAs that do not exist

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/shared-oauth2-credential/plan.md (Progress, rows 2.1–2.5)
- **Detail**: Rows 2.1–2.5 are stamped `30a780d`, which is not in the repository (the history was rewritten). The phase landed as f16b6f7. Rows 1.x and 3.1 have the same problem (`af37a4a`, `795b349`), but those belong to other phases.
- **Fix**: Re-stamp rows 2.1–2.5 with f16b6f7.
- **Decision**: FIXED — rows 2.1–2.5 re-stamped. The phase 1 and 3 SHAs are left for their own reviews.

### F2 — Two exported types named `NextcloudCredentialData`

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: nodes/shared/parse.ts:181 and nodes/shared/nextcloudCredentials.ts
- **Detail**: `parse.ts` exports the Basic-only `NextcloudCredentialData` that Files, Deck and News use. `nextcloudCredentials.ts` exports a Basic-or-OAuth2 union with the same name. This can confuse future imports. Behaviour is correct today.
- **Fix**: When the next app node adopts OAuth2, migrate it to the shared helper and remove the Basic-only copy.
- **Decision**: SKIPPED — the migration belongs to the next slice (S2/S3). Nothing breaks now.
