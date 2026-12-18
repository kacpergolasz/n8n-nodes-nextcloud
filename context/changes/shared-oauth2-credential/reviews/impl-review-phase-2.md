<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Shared Nextcloud OAuth2 Credential (Proven on Calendar)

- **Plan**: context/changes/shared-oauth2-credential/plan.md
- **Scope**: Phase 2 of 3 (`git diff shared-oauth2-credential/p1...shared-oauth2-credential/p2`: b19924a, 2750404, 69f4354)
- **Date**: 2026-12-18
- **Verdict**: NEEDS ATTENTION (before triage) → all warnings fixed or deferred
- **Findings**: 0 critical, 4 warnings, 3 observations

Independent re-review. It replaces the earlier self-review of this phase, which reported no findings.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | WARNING |

All planned changes are present and match their intent. They include the `authentication` selector (default `basicAuth`, so existing workflows keep working), both credentials gated by `displayOptions`, and auth-mode-aware `getCredentials`/`nextcloudRequest`. `nextcloudRequest` no longer hard-codes `'nextcloudApi'`. The phase also adds OAuth2 token, client-secret and Bearer redaction on both error paths (`execute` and `listSearch`), plus tests and README setup steps. The warnings are about how much the tests prove and how accurate the docs are. The code itself has no defects.

## Findings

### F1 — Node auth wiring and request routing are not covered by tests

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: nodes/NextcloudCalendar/NextcloudCalendar.node.ts:50, nodes/NextcloudCalendar/GenericFunctions.ts:114
- **Detail**: Progress rows 2.1 ("exposes `authentication` selector and both credentials with `displayOptions`") and 2.2 ("no hard-coded `'nextcloudApi'` in `nextcloudRequest`") are listed as automated and ticked. No test checks either one; the tests only cover `getCredentials`. The `basicAuth` default is what keeps existing workflows working after upgrade (Migration Notes, profile A8), and nothing locked it in. Manual row 2.6 (the right credential picker for each mode) also depends on these declarative `displayOptions`. Profile Q2 says logic that a script can test gets a test.
- **Fix**: Add `test/authWiring.test.ts`. It checks that the selector comes first with default `basicAuth`, that the two credentials are gated on `displayOptions`, and that `nextcloudRequest` calls `httpRequestWithAuthentication` with `nextcloudApi` / `nextcloudOAuth2Api` for each mode (and uses an explicit name when one is passed).
- **Decision**: FIXED. Added `nodes/NextcloudCalendar/test/authWiring.test.ts` (5 tests). Row 2.6 stays manual because the UI rendering of the picker still needs a person to look at it.

### F2 — Bearer tests do not prove the generic Bearer regex

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: nodes/NextcloudCalendar/test/scrubSecrets.test.ts:62
- **Detail**: Both Bearer tests also pass the same token as `accessToken`, so the literal-value replacement redacts it before the regex runs. When I deleted both Bearer regexes from `scrubSecrets.ts`, every test still passed. The plan needs a generic `Bearer <token>` redaction, and it matters in practice. `credentials` is loaded once before the item loop, so an access token that n8n refreshes during the run is not in the scrub list, and only the regex would catch it (profile X2).
- **Fix**: Add a test that redacts `Authorization: Bearer …` and a bare `Bearer …` without passing the token in.
- **Decision**: FIXED. Added "redacts Bearer tokens it was not given". With the regexes removed, this test fails (checked by mutating the code).

### F3 — README says the OAuth2 credential is reused by suite nodes

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: README.md:33
- **Detail**: The new bullet says the OAuth2 credential is "reused by suite nodes". The README also lists Nextcloud Files (and the repo has Deck), and both accept only `nextcloudApi`. The plan says "OAuth2 is proven only on Calendar in this slice". A reader would look for an Authentication selector on Files and not find one (profile P2: a stale doc is a bug).
- **Fix**: Change it to "currently supported by Nextcloud Calendar only".
- **Decision**: FIXED.

### F4 — CI never runs `npm test`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: .github/workflows/ci.yml:29
- **Detail**: CI runs `npm ci`, lint and build, but not tests. Row 2.5 (`npm test`) and the whole OAuth2 "no secrets in errors" guarantee rest on vitest, so a green PR check does not show they pass (profile Q4). This predates the change and is repo-wide.
- **Fix**: Add a `npm test` step to `ci.yml`.
- **Decision**: DEFERRED as #77 (follow-up, sub-issue of #39). It is a repo-wide CI change outside the S-02 slice (profile S2). This review ran the tests locally (99/99 pass).

### F5 — Unplanned CI Node pin in the phase branch

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: .github/workflows/ci.yml:24
- **Detail**: `69f4354 fix(ci): pin CI Node to 24` is not in the plan. It is a separate `fix(ci)` commit that factory §4a requires for a check that was already failing before this change, the comment explains why, and #64 tracks the Node 26 upgrade.
- **Fix**: None needed.
- **Decision**: SKIPPED. Benign, documented, and required to get CI green.

### F6 — `getNodeParameter('authentication', 0, 'basicAuth')` in load-options context

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: nodes/NextcloudCalendar/GenericFunctions.ts:86, :124
- **Detail**: `ILoadOptionsFunctions.getNodeParameter` is `(name, fallbackValue?, options?)`. From `listSearch`, the `0` is read as the fallback and `'basicAuth'` as `options`. If the parameter were ever missing, the fallback `0` would still map to `nextcloudApi`, so the outcome is correct, but only by accident.
- **Fix**: None now. Shared helpers in n8n core nodes use the same call (e.g. GitHub's `authentication` lookup).
- **Decision**: SKIPPED. It is mainstream n8n usage (A1) and behaves correctly.

### F7 — `listSearch/getCalendars.ts` no longer passes Prettier

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: nodes/NextcloudCalendar/listSearch/getCalendars.ts:8
- **Detail**: The new `toScrubSecretsInput` signature is longer than Prettier's line width. This file passed `prettier --check` at p1, and now it fails. The other three Calendar files this phase touched already failed Prettier at p1.
- **Fix**: Run `prettier --write` on the file.
- **Decision**: SKIPPED. CI has no format check, and Prettier drift in these files existed before this change, so a format-only pass belongs in its own change.

## Success criteria

Run locally on Node 24.24.0 (the CI version):

| Check | Result |
|---|---|
| `npm ci` | pass |
| `npm run build` | pass |
| `npm run lint` | pass (0 errors, 9 warnings, all outside this phase's code or about icon variants that predate it) |
| `npm test` | pass: before fixes 8 files / 93 tests; after fixes 9 files / 99 tests |
| GitHub CI (lint + build) | see PR #73 |

Manual: 2.6 (credential picker per mode in the n8n UI) is still `- [ ]`. That's correct, because no UI evidence exists. The new tests cover the declarative `displayOptions` the picker depends on, and the visual check stays with Kacper.

## Triage summary

- Fixed: F1, F2, F3
- Deferred: F4 → #77
- Skipped: F5, F6, F7
