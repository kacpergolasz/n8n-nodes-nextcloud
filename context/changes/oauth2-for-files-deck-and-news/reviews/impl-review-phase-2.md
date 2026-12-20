<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: OAuth2 for Files, Deck and News

- **Plan**: context/changes/oauth2-for-files-deck-and-news/plan.md
- **Scope**: Phase 2 of 4 (Deck), diff `p1-review...p2`
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical 0 warnings 1 observations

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

- Plan vs. code: selector and dual credentials with `displayOptions` (`NextcloudDeck.node.ts`), `getCredentials` delegating to `getNextcloudCredentials`, `DeckClient.fromN8nContext` resolving the credential once and storing `credentialName` for `httpRequestWithAuthentication` (`deck.client.ts:70-80,203-207`), pickers and `execute()` scrubbing through `toScrubSecretsInput`. All MATCH; no EXTRA or MISSING files. No remaining hard-coded `'nextcloudApi'` in non-test Deck code.
- Backward compatibility: `getNodeParameter('authentication', 0, 'basicAuth')` defaults to Basic; Deck has no trigger.
- Secrets: OAuth2 scrub input carries access token, refresh token and client secret; Basic keeps username and app password. `authWiring.test.ts` covers this with fixture tokens.
- Re-run independently: `npm test` 348 passed; `npm run lint` 0 errors (5 warnings, all in the Files/News trigger nodes, outside this phase); `npm run lint:safety` clean; `npm run build` successful.
- Progress rows 2.1-2.5 are automated and all reproduced above. No manual rows in this phase.

## Findings

### F1 — Deck Bearer path unverified live

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: nodes/NextcloudDeck/deck.client.ts
- **Detail**: The plan names Deck Bearer auth as an unverified assumption settled by Phase 4's live e2e. Phase 2 unit tests mock `httpRequestWithAuthentication`, so they cannot prove it. This is by design.
- **Fix**: None now; Phase 4 owns it.
- **Decision**: SKIPPED — covered by planned Phase 4 live verification.
