<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Shared Nextcloud OAuth2 Credential (Proven on Calendar) — Phase 3

- **Plan**: context/changes/shared-oauth2-credential/plan.md
- **Scope**: Phase 3 of 3 (`git diff shared-oauth2-credential/p2-review...shared-oauth2-credential/p3`), plus a read of the Phase 1–2 code that Phase 3 verifies
- **Date**: 2026-12-19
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
| Success Criteria | WARNING |

## Scope and evidence

Phase 3 is a manual verification phase: the plan lists no file changes. The p3 branch holds two docs-only commits (`2c3c2cd`, `fb43efc`). They touch `plan.md` Progress (3.1 SHA) and `change.md` `updated`. That matches the plan. There is no unplanned or missing code.

Independent checks, run locally on the review branch with Node 24 and `npm ci --ignore-scripts` (the default install fails building a native dependency here):

- `npm run lint`: 0 errors, 5 warnings. All 5 are `non-required-fields-in-collection` in the News trigger, outside this change.
- `npm run lint:safety`: clean.
- `npm test`: 324 passed (324).
- `npm run build`: successful.
- CI `build` job: pass on PR #81 and PR #82.
- `prettier --check .` reports 142 files. CI does not run it and this change did not introduce it, so I ignored it.

Code read for what Phase 3 exercises: `credentials/NextcloudOAuth2Api.credentials.ts`, `nodes/shared/nextcloudCredentials.ts`, `nodes/shared/scrubSecrets.ts`, `NextcloudCalendar` node wiring, `nextcloudRequest`, `getCalendars`.

- The credential extends `oAuth2Api`, and its OAuth endpoints are derived from `baseUrl`.
- The node shows one credential per `authentication` value through `displayOptions`.
- Requests go through `httpRequestWithAuthentication` with the mode-resolved credential name, so n8n injects and refreshes the token.
- Scrubbing covers access token, refresh token, client secret and `Bearer` blobs, and Basic Auth behaviour is preserved.
- I found no leak path in the execute or list-search error handlers.

## Findings

### F1 — Phase 3 manual gate (3.2–3.6) not yet run

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/changes/shared-oauth2-credential/plan.md:290-294
- **Detail**: Items 3.2–3.6 stay `- [ ]`, which is honest. The consent flow needs a real Nextcloud instance and an interactive browser. This session has neither: Docker is permission-denied and no Nextcloud URL or credentials are configured. Profile Q2 requires trying to automate first, and no automated substitute for live OAuth consent exists, because the plan says "None in CI". The commit message "North-star OAuth2 local verification" could be read as the verification having happened, but it only re-ran build, lint and test (3.1).
- **Fix**: None in code. The steps go to "Manual checks for Kacper" in the PR body. The change stays `implementing` until they pass.
- **Decision**: DEFERRED — human gate by plan design (S-02), listed in the PR body. No code defect, so no follow-up issue.

### F2 — `authentication` read with `getNodeParameter(name, 0, 'basicAuth')` in list-search context

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: nodes/NextcloudCalendar/GenericFunctions.ts:~193 (`nextcloudRequest`) and `getNextcloudCredentials` in nodes/shared/nextcloudCredentials.ts
- **Detail**: `nextcloudRequest` and `getNextcloudCredentials` are shared by `IExecuteFunctions` and `ILoadOptionsFunctions`. In the load-options context the second argument of `getNodeParameter` is a fallback value, not an item index. So `0` becomes the fallback and `'basicAuth'` lands in the options slot. The node parameter has a default, so the value is normally present and the build and tests pass. But an unset value would hit `parseRequiredString(0)` and throw. I cannot confirm this without a live n8n. Manual item 3.4 (calendar picker in list mode under OAuth2) exercises the same path.
- **Fix**: If 3.4 fails, give the helper a context-aware read. I did not change it speculatively.
- **Decision**: SKIPPED — no failing evidence, and manual check 3.4 will show it.

## Restack

No branches sit above `shared-oauth2-credential/p3-review`. Nothing was restacked.

## Notes

`change.md` status is left at `implementing` rather than stamped `impl_reviewed`. The phase's manual gate is open, and the plan says not to treat the change as implemented before it passes.
