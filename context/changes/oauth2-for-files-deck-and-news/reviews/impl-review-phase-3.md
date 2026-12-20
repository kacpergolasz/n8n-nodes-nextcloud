<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: OAuth2 for Files, Deck and News

- **Plan**: context/changes/oauth2-for-files-deck-and-news/plan.md
- **Scope**: Phase 3 of 4 (News), commits `799e1ea`, diff `p2-review...p3`
- **Date**: 2026-12-20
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
| Success Criteria | PASS |

## Verification

Independent review; the earlier placeholder was not used. Run on Node 24 (as CI):

| Check | Result |
|-------|--------|
| `npm run lint` | 0 errors, 5 warnings (all in the untouched `NextcloudNewsTrigger.node.ts`, `non-required-fields-in-collection`; not introduced by this phase) |
| `npm run lint:safety` | 0 errors, same 5 warnings |
| `npm test` | 36 files, 359 tests pass (includes `NextcloudNews/test/authWiring.test.ts` and the trigger poll test) |
| `npm run build` | successful |

Plan vs. code:
- Selector first in `properties`, default `basicAuth`, both credentials gated by `displayOptions` (`NextcloudNews.node.ts:51-88`). MATCH.
- `getCredentials` delegates to `getNextcloudCredentials`; `newsRequest` authenticates with `credentials.credentialName` (`GenericFunctions.ts:96-113`). No `'nextcloudApi'` literal is left in News helpers. MATCH.
- `execute()` catch and the News/trigger pickers scrub with `toScrubSecretsInput` (token, refresh token, client secret). Tests assert none of the three reach the error text. MATCH.
- Trigger stays Basic-only: `NextcloudNewsTrigger.node.ts:30` unchanged; test shows a context without the parameter resolves `nextcloudApi`. MATCH.
- Manual items: none in Phase 3. Progress rows 3.1-3.5 are all `[x]`, and I reproduced each.

## Findings

### F1 — News Bearer routing is still unproven against a live Nextcloud

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: plan.md "Deck/News Bearer" (Critical Implementation Details); Phase 4 rows 4.3-4.4
- **Detail**: Unit tests mock `httpRequestWithAuthentication`, so they prove which credential is selected, not that the News REST routes accept the Bearer token. The plan already schedules this for Phase 4 and says to stop that app's rollout if it fails.
- **Fix**: None in Phase 3. Phase 4 must cover a News call under OAuth2 in the e2e workflow.
- **Decision**: SKIPPED — already planned in Phase 4 (plan.md rows 4.3/4.4); no change needed here.
