# OAuth2 for Files, Deck and News Implementation Plan

## Overview

Make the shared `nextcloudOAuth2Api` credential (proven on Calendar in S-02) work on the **Files**, **Deck** and **News** action nodes. Each node gets the same **Authentication → Basic Auth / OAuth2** selector (default `basicAuth`), both credentials declared with `displayOptions`, requests routed by the active credential name, errors scrubbed through the shared scrubber, and the list-or-id pickers working under OAuth2.

## Current State Analysis

- The shared building blocks already exist from S-02: `getNextcloudCredentials`, `resolveCredentialName`, `parseNextcloudCredential`, `toScrubSecretsInput` (`nodes/shared/nextcloudCredentials.ts`) and an OAuth2-aware `scrubSecrets` (`nodes/shared/scrubSecrets.ts`). Calendar consumes them (`nodes/NextcloudCalendar/GenericFunctions.ts:1-15`, `NextcloudCalendar.node.ts:50-149`), with a wiring test (`nodes/NextcloudCalendar/test/authWiring.test.ts`).
- Files, Deck and News each keep a private, Basic-only `getCredentials` that calls `parseBasicNextcloudCredentials(await context.getCredentials('nextcloudApi'))`: `nodes/NextcloudFiles/GenericFunctions.ts:163`, `nodes/NextcloudDeck/GenericFunctions.ts:77`, `nodes/NextcloudNews/GenericFunctions.ts:96`.
- The literal `'nextcloudApi'` is also hard-coded in the request calls: `nextcloudRequest` (Files, `GenericFunctions.ts:179`), `newsRequest` (News, `GenericFunctions.ts:112`), and `DeckClient` (`deck.client.ts:65` reads `baseUrl`; `deck.client.ts:200-203` authenticates), plus each node's `credentials: [{ name: 'nextcloudApi', required: true }]` (`NextcloudFiles.node.ts:49`, `NextcloudDeck.node.ts:50`, `NextcloudNews.node.ts:50`).
- Each node's `execute()` catch path scrubs with `{ appPassword, username }` only (`NextcloudFiles.node.ts:155-158`, `NextcloudDeck.node.ts:159-162`, News likewise); under OAuth2 that would leak nothing useful and miss the Bearer token.
- Files/News triggers (`NextcloudFilesTrigger`, `NextcloudNewsTrigger`) import the same `getCredentials` / request helpers from the app's `GenericFunctions`. They have no `authentication` parameter, so an auth-aware helper that defaults to `basicAuth` keeps them on Basic Auth unchanged.
- A live harness already exists: `test/e2e/` boots n8n 3.5.6 + Nextcloud 35 in Docker, registers an OAuth client, plays the consent screen and exports decrypted credentials for a leak check (`test/e2e/oauth2.e2e.test.ts`, rows 3.2-3.6 of S-02). It only covers Calendar today.

## Desired End State

An author picks **Authentication → OAuth2** on Files, Deck or News, selects the *Nextcloud OAuth2 API* credential, and every operation and picker (Files `getFolders`, Deck `getBoards`/`getStacks`, News `getFolders`) behaves as under Basic Auth. Existing workflows (no `authentication` value saved) keep running on Basic Auth. No access/refresh token or client secret reaches outputs or errors. Verified by unit tests plus the Docker e2e harness extended to these nodes. Triggers stay Basic-only.

### Key Discoveries:

- One shared helper already covers credential resolution; no per-app request adapter is needed — each app's `getCredentials` becomes a one-line delegate to `getNextcloudCredentials`, and its request function takes `credentialName` from the resolved credential (answers the issue's "shared helper vs adapter" unknown).
- `DeckClient.fromN8nContext` reads credentials itself, so the credential name must be resolved there and stored on the client for `httpRequestWithAuthentication`.
- n8n returns a node parameter's default when it is absent, so `getNodeParameter('authentication', 0, 'basicAuth')` is safe from triggers and from workflows saved before this change.

## What We're NOT Doing

- Triggers (Files Trigger, News Trigger): no selector; they keep Basic Auth (named follow-up, profile S2).
- Talk (joins when it lands), Calendar changes, a new credential type, new scopes (Nextcloud OAuth2 has none).
- A generic cross-app request engine or adapter layer (profile S3): only the existing shared helpers are reused.
- Changing Basic Auth behaviour, npm publish, username auto-discovery.

## Implementation Approach

Do it app by app, smallest-risk first, each phase a vertical slice (selector + credentials + helper + scrubbing + tests) that ships on its own. Files goes first because it holds the most call sites and `getFolders`. Deck second (the client needs a structural change). News third. A final phase extends the live e2e harness and documentation, because Bearer handling of the Deck and News REST paths is the plan's one real unknown and only a live Nextcloud can settle it.

## Critical Implementation Details

- **Deck client:** `DeckClient.fromN8nContext` must resolve the credential once (via the shared helper) and keep `credentialName` for every request; do not read the node parameter per request.
- **Trigger safety:** the Files/News helpers are shared with the triggers. Keep the `authentication` default at `basicAuth` and add a test that a context without the parameter still authenticates with `nextcloudApi`.
- **Deck/News Bearer:** Deck and News REST endpoints use OCS/app routes. Bearer auth on these is expected to work (Nextcloud authenticates the OAuth2 token before routing) but is unverified; Phase 4 settles it live. If it fails for an app, stop that app's rollout and record it rather than shipping a broken selector.

## Phase 1: Files — authentication selector and OAuth2 routing

### Overview

Wire the Files node (and its `getFolders` picker) for Basic or OAuth2.

### Changes Required:

#### 1. Authentication selector + dual credentials

**File**: `nodes/NextcloudFiles/NextcloudFiles.node.ts`

**Intent**: Offer the same selector as Calendar and gate each credential on it.

**Contract**: First property `authentication` (`options`, `noDataExpression`, `Basic Auth`/`OAuth2`, default `basicAuth`); `credentials` becomes the two `displayOptions`-gated entries used in `NextcloudCalendar.node.ts:50-70`.

#### 2. Auth-aware helpers and types

**File**: `nodes/NextcloudFiles/GenericFunctions.ts`, `nodes/NextcloudFiles/resources/*/types.ts`, `nodes/NextcloudFiles/listSearch/getFolders.ts`

**Intent**: Resolve the active credential once and route every request through it.

**Contract**: `getCredentials` delegates to `getNextcloudCredentials`; `NextcloudCredentialData` becomes the shared union; `nextcloudRequest` (called with only `context`, not the credential bag) resolves the credential name from the node's `authentication` parameter via `resolveCredentialName`, exactly as Calendar's `nextcloudRequest` does, instead of the literal `'nextcloudApi'`. The `getFolders` cache key (`buildPathListSearchCacheKey`) must include the credential name so Basic and OAuth2 results never share a cache entry.

#### 3. Scrub with the active mode's secrets

**File**: `nodes/NextcloudFiles/NextcloudFiles.node.ts`, `nodes/NextcloudFiles/listSearch/getFolders.ts`, `nodes/NextcloudFiles/shared/scrubSecrets.ts`

**Intent**: Redact OAuth2 material at the error boundary, as Calendar does.

**Contract**: use `toScrubSecretsInput(credentials)`; the app's `scrubSecrets` re-exports the shared scrubber.

#### 4. Tests

**File**: `nodes/NextcloudFiles/test/authWiring.test.ts` (new), existing Files tests

**Intent**: Prove selector shape, credential gating, credential-name routing for both modes, scrubbing of fixture tokens in the error path, and that the Files Trigger poll path still uses `nextcloudApi` with no `authentication` parameter.

**Contract**: mirror `nodes/NextcloudCalendar/test/authWiring.test.ts`; exercise production helpers (profile Q1).

#### 5. Early Bearer probe for Deck and News

**File**: `test/e2e/` (new spec seeding Phase 4), `test/e2e/compose.yml` / `globalSetup.ts` (app install)

**Intent**: Learn in Phase 1, before Deck and News are wired, whether their REST paths accept an OAuth2 Bearer token.

**Contract**: install Deck and News in the e2e Nextcloud and issue one Bearer-authenticated GET to each REST base (`/index.php/apps/deck/api/v1.0/boards`, `/index.php/apps/news/api/v1-3/folders`). Docker is not available to the agent session, so this runs in CI: the `e2e` label on the Phase 1 PR starts `.github/workflows/e2e.yml`. If either path rejects Bearer, stop and raise it before Phases 2 and 3.

### Success Criteria:

#### Automated Verification:

- Files wiring tests pass: `npx vitest run nodes/NextcloudFiles nodes/NextcloudFilesTrigger`
- Full unit suite passes: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build succeeds: `npm run build`
- Bearer probe passes in the labelled e2e workflow: `gh pr checks <pr>` (check `e2e`)

---

## Phase 2: Deck — authentication selector and OAuth2 routing

### Overview

Same slice for Deck, including the REST client.

### Changes Required:

#### 1. Authentication selector + dual credentials

**File**: `nodes/NextcloudDeck/NextcloudDeck.node.ts`

**Intent / Contract**: as Phase 1 item 1.

#### 2. Client and helpers

**File**: `nodes/NextcloudDeck/deck.client.ts`, `nodes/NextcloudDeck/GenericFunctions.ts`, `nodes/NextcloudDeck/listSearch/getBoards.ts`, `getStacks.ts`

**Intent**: Make `DeckClient` authenticate with the active credential.

**Contract**: `fromN8nContext` resolves credentials through `getNextcloudCredentials`, takes `baseUrl` from them and stores `credentialName`; `httpRequestWithAuthentication` uses it (`deck.client.ts:65`, `:200-203`). `getCredentials` delegates to the shared helper. Pickers and `execute()` scrub with `toScrubSecretsInput`.

#### 3. Tests

**File**: `nodes/NextcloudDeck/test/authWiring.test.ts` (new), update `deck.client.test.ts`, `NextcloudDeck.execute.test.ts`

**Intent / Contract**: selector and gating shape, `DeckClient` requests use `nextcloudOAuth2Api` under OAuth2 and `nextcloudApi` otherwise, error scrubbing with fixture tokens.

### Success Criteria:

#### Automated Verification:

- Deck tests pass: `npx vitest run nodes/NextcloudDeck`
- Full unit suite passes: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build succeeds: `npm run build`

---

## Phase 3: News — authentication selector and OAuth2 routing

### Overview

Same slice for News.

### Changes Required:

#### 1. Authentication selector + dual credentials

**File**: `nodes/NextcloudNews/NextcloudNews.node.ts`

**Intent / Contract**: as Phase 1 item 1.

#### 2. Helpers

**File**: `nodes/NextcloudNews/GenericFunctions.ts`, `nodes/NextcloudNews/listSearch/getFolders.ts`

**Intent**: Route `newsRequest` through the active credential.

**Contract**: `getCredentials` delegates to the shared helper; `newsRequest` authenticates with the resolved credential name (`GenericFunctions.ts:105-113`). `execute()` and `getFolders` scrub with `toScrubSecretsInput`.

#### 3. Tests

**File**: `nodes/NextcloudNews/test/authWiring.test.ts` (new), plus the News Trigger poll test

**Intent / Contract**: as Phase 1 item 4; the News Trigger keeps `nextcloudApi`.

### Success Criteria:

#### Automated Verification:

- News and trigger tests pass: `npx vitest run nodes/NextcloudNews nodes/NextcloudNewsTrigger`
- Full unit suite passes: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build succeeds: `npm run build`

---

## Phase 4: Live OAuth2 verification, docs, roadmap

### Overview

Prove Bearer works on the real Files, Deck and News endpoints through the e2e harness, then document it.

### Changes Required:

#### 1. Extend the e2e stack and suite

**File**: `test/e2e/oauth2.e2e.test.ts` (or a sibling `suiteOauth2.e2e.test.ts`), `test/e2e/nextcloud.ts`, `test/e2e/compose.yml` / `globalSetup.ts` if app install is needed

**Intent**: Run one representative operation per app under OAuth2 (Files: create folder + list via `getFolders`-backed list; Deck: create/get board; News: create/list folder), check Basic Auth is unchanged, and check no token or client secret appears in outputs or in an authentication-failure error (reuse the S-02 leak check).

**Contract**: Deck and News are not in the plain `nextcloud` image; install them with `occ app:install deck` / `news` in global setup (shared with the Phase 1 probe). The agent session has no Docker access, so the suite runs through the `e2e`-labelled PR workflow. If the app store is unreachable in the harness, keep Files automated and run Deck/News through a documented local step in `test/n8n-cli/`, listing it in the PR as a manual check.

#### 2. Docs

**File**: `README.md`, `CHANGELOG.md`, `context/foundation/roadmap.md`, `test/e2e/README.md`

**Intent**: Document OAuth2 for the three nodes (triggers stay Basic-only), record the change and the Talk/triggers follow-ups.

**Contract**: README auth section lists which nodes support OAuth2; roadmap row for this change added.

### Success Criteria:

#### Automated Verification:

- Build and unit suite pass: `npm run build && npm test`
- Lint and safety lint pass: `npm run lint && npm run lint:safety`
- E2E workflow passes on the PR labelled `e2e`: `gh pr checks <pr>` (locally: `npm run test:e2e`)

#### Manual Verification:

- Deck and News OAuth2 smoke per `test/n8n-cli/` only if the app store was unreachable in the harness

---

## Testing Strategy

### Unit Tests:

- Per node: selector shape and default, credential gating, credential-name routing for both modes, scrubbing of fixture access/refresh tokens and client secret, picker works under both modes.
- Triggers still resolve `nextcloudApi` without an `authentication` parameter.

### Integration Tests:

- E2E harness: OAuth2 consent once, then one operation per app, Basic Auth regression, leak check with an authentication failure.

### Manual Testing Steps:

1. Only if app install is impossible in the harness: run the Deck and News OAuth2 smoke per `test/n8n-cli/README.md`.

## Performance Considerations

None. The `getFolders` cache key gains the credential name only.

## Migration Notes

Existing workflows have no `authentication` value and default to `basicAuth`: no migration.

## References

- Feature issue: https://github.com/kacpergolasz/n8n-nodes-nextcloud/issues/83
- Prior change: `context/changes/shared-oauth2-credential/plan.md`
- Pattern to copy: `nodes/NextcloudCalendar/NextcloudCalendar.node.ts`, `nodes/NextcloudCalendar/test/authWiring.test.ts`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Files — authentication selector and OAuth2 routing

#### Automated

- [x] 1.1 Files wiring tests pass — 1c08520
- [x] 1.2 Full unit suite passes — 1c08520
- [x] 1.3 Lint passes — 1c08520
- [x] 1.4 Safety lint passes — 1c08520
- [x] 1.5 Build succeeds — 1c08520
- [x] 1.6 Bearer probe passes in the labelled e2e workflow — 1c08520

### Phase 2: Deck — authentication selector and OAuth2 routing

#### Automated

- [x] 2.1 Deck tests pass — aa04c24
- [x] 2.2 Full unit suite passes — aa04c24
- [x] 2.3 Lint passes — aa04c24
- [x] 2.4 Safety lint passes — aa04c24
- [x] 2.5 Build succeeds — aa04c24

### Phase 3: News — authentication selector and OAuth2 routing

#### Automated

- [x] 3.1 News and trigger tests pass — 799e1ea
- [x] 3.2 Full unit suite passes — 799e1ea
- [x] 3.3 Lint passes — 799e1ea
- [x] 3.4 Safety lint passes — 799e1ea
- [x] 3.5 Build succeeds — 799e1ea

### Phase 4: Live OAuth2 verification, docs, roadmap

#### Automated

- [x] 4.1 Build and unit suite pass — 831ada8
- [x] 4.2 Lint and safety lint pass — 831ada8
- [x] 4.3 E2E workflow passes on the PR labelled `e2e` — 831ada8

#### Manual

- [x] 4.4 Deck and News OAuth2 smoke only if the app store was unreachable — n/a: app store reachable, Deck and News covered by the e2e suite (831ada8)
