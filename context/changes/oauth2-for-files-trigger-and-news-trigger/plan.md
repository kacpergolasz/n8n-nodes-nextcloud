# OAuth2 for Files Trigger and News Trigger Implementation Plan

## Overview

Give **Nextcloud Files Trigger** and **Nextcloud News Trigger** the same **Authentication → Basic Auth / OAuth2** selector the action nodes have (default `basicAuth`), and make reading that parameter correct in every n8n context. Feature issue: #87.

Complexity: **LOW**. Both triggers already send requests through the shared, auth-aware helpers, so the change is node descriptions, one shared reader and tests. No data model, no new credential.

## Current State Analysis

- Both triggers declare only `credentials: [{ name: 'nextcloudApi', required: true }]` and have no `authentication` property (`nodes/NextcloudFilesTrigger/NextcloudFilesTrigger.node.ts:30`, `nodes/NextcloudNewsTrigger/NextcloudNewsTrigger.node.ts:30`).
- Requests already route by the resolved credential: `FilesClient.fromN8nContext`, `NewsClient.fromN8nContext` and `newsRequest` all take `credentialName` from `getNextcloudCredentials`. The pickers (`getFolders`, `getFeeds`) and poll error paths go through the same helpers.
- `getNextcloudCredentials` calls `getNodeParameter('authentication', 0, 'basicAuth')` (`nodes/shared/nextcloudCredentials.ts:143`). That is the execute-context signature (`name, itemIndex, fallback`). In poll and load-options contexts the signature is `name, fallback` (`n8n-workflow` `interfaces.d.ts`), so `0` is the fallback and a missing value reaches Basic Auth only by accident.
- `nodes/NextcloudCalendar/GenericFunctions.ts:195` repeats the same call, and Calendar's pickers run it in a load-options context.
- Poll error scrubbing is uneven: Files bootstrap scrubs with no secrets (`pollDirectory.ts:314`); News passes the whole credential object instead of `toScrubSecretsInput` (`pollNews.ts`, `runNewsPoll`).
- The test harness already mimics a missing `authentication` value per context (`nodes/shared/test/executeHarness.ts:253`, `:297`, `:384`). The hand-written mock in `nodes/NextcloudFiles/test/authWiring.test.ts` ("trigger compatibility") uses the execute signature for a trigger.
- The Docker e2e suite covers the action nodes under OAuth2 (`test/e2e/*-oauth2.e2e.test.ts`); no live test runs a trigger.

## Desired End State

An author picks **Authentication → OAuth2** on either trigger, selects the *Nextcloud OAuth2 API* credential, and the pickers, manual test step and activated polling all work. Saved workflows without the parameter keep using Basic Auth. No token or client secret reaches outputs or errors. A live e2e run shows each trigger firing under OAuth2.

### Key Discoveries:

- Only the node descriptions block OAuth2 today; no request code changes.
- n8n fills a declared property's default into saved workflows, so existing trigger workflows resolve to `basicAuth` and keep their `nextcloudApi` credential. `version` stays 1.
- Poll state (snapshot, article watermark) does not depend on the auth mode, so switching a workflow to OAuth2 for the same account does not re-seed or re-fire.

## What We're NOT Doing

- Changing poll behaviour, including the existing soft-fail after initialization (the Files Trigger stays silent when a listing fails, for example after access is revoked).
- A shared constant for the selector across the six nodes: each node keeps it inline, as today.
- Talk, webhook triggers, a new credential type, npm release.

## Implementation Approach

One phase. Add the selector and gated credentials to both triggers (copy `NextcloudFiles.node.ts:49-93`). Move "how the authentication mode is read" into one context-aware function in `nodes/shared/nextcloudCredentials.ts` and use it from both current call sites. Align poll error scrubbing with `toScrubSecretsInput`. Prove it with unit tests and live e2e.

## Design Pattern

**Pattern**: none. The change reuses the existing shared credential resolver.

**Why here**: the resolver already covers both auth modes; the triggers only need to declare them, and the one reader needs the right argument position.

## Critical Implementation Details

`getNodeParameter`'s second argument means `itemIndex` on execute contexts and `fallbackValue` on poll and load-options contexts, so one positional call cannot serve both. Tell them apart at run time (execute contexts have `getInputData`; the other two do not). Unit mocks must follow the real signature of the context they stand for, including an execute mock that has `getInputData`.

## Phase 1: OAuth2 on both polling triggers

### Overview

The selector, the corrected parameter reader, tests (unit and live) and docs.

### Changes Required:

#### 1. Context-aware authentication reader

**File**: `nodes/shared/nextcloudCredentials.ts`, `nodes/NextcloudCalendar/GenericFunctions.ts`

**Intent**: One place reads `authentication`, passing `basicAuth` as the fallback in every context.

**Contract**: exported `readAuthenticationMode(context: NextcloudRequestContext): NextcloudAuthenticationMode`, used by `getNextcloudCredentials` and Calendar's `nextcloudRequest`.

#### 2. Trigger descriptions

**File**: `nodes/NextcloudFilesTrigger/NextcloudFilesTrigger.node.ts`, `nodes/NextcloudNewsTrigger/NextcloudNewsTrigger.node.ts`

**Intent**: Offer Basic Auth or OAuth2, as the action nodes do.

**Contract**: first property `authentication` (`options`, `noDataExpression`, default `basicAuth`); `credentials` becomes the two `displayOptions`-gated entries.

#### 3. Poll error scrubbing

**File**: `nodes/NextcloudFilesTrigger/pollDirectory.ts`, `nodes/NextcloudNewsTrigger/pollNews.ts`

**Intent**: Redact the active mode's secrets on every poll error path.

**Contract**: bootstrap and listing errors scrub with `toScrubSecretsInput(credentials)` when credentials can be read.

#### 4. Unit tests

**File**: `nodes/NextcloudFilesTrigger/test/`, `nodes/NextcloudNewsTrigger/test/`, `nodes/NextcloudFiles/test/authWiring.test.ts`

**Intent**: Prove selector shape and gating; poll and each picker use `nextcloudOAuth2Api` under OAuth2 and `nextcloudApi` otherwise; a missing value resolves to Basic Auth because the fallback is `'basicAuth'`; OAuth2 tokens and client secret are redacted from poll errors (bootstrap and listing).

**Contract**: run the production `poll` and `listSearch` methods (profile Q1). Move the "trigger compatibility" mock to the poll signature.

Existing execute-context mocks without `getInputData` would be read as poll contexts: with only the reader changed, 25 tests fail with `Authentication is required`. Add `getInputData` to those mocks (they stand for execute contexts); do not loosen the run-time check. Files: `nodes/NextcloudDeck/test/{GenericFunctions,deck.client}.test.ts`, `nodes/NextcloudFiles/test/{authWiring,files.client}.test.ts`, `nodes/NextcloudNews/test/{authWiring,itemGetAll,news.client}.test.ts`.

#### 5. Live e2e

**File**: `test/e2e/files-trigger-oauth2.e2e.test.ts`, `test/e2e/news-trigger-oauth2.e2e.test.ts` (new), `test/e2e/oauth2.ts`, `test/e2e/nextcloud.ts`, `test/e2e/action-responses.e2e.test.ts`, `test/e2e/README.md`

**Intent**: Show each trigger working in a real n8n with the OAuth2 credential.

**Contract**: per trigger, activate a workflow polling every minute, then create the change (a file in a watched folder; a new feed with articles) and wait for the execution it causes; no fixed sleeps. Run n8n with its default poll settings; its first scheduled tick is the one that seeds, so keep making changes until the trigger runs (phase 1 review, F1). Call the trigger's pickers through `dynamic-node-parameters` under OAuth2. Run the leak check on the execution data. Move the feed-file and raw-request helpers out of `action-responses.e2e.test.ts` so both suites share them.

#### 6. Docs

**File**: `README.md`, `CHANGELOG.md`, `context/foundation/roadmap.md`

**Intent**: Say that the triggers support OAuth2 and drop the "Basic Auth only (#87)" notes.

**Contract**: README auth section; the Unreleased OAuth2 entry in the changelog; a roadmap entry for this change and the S-15 follow-up line.

### Success Criteria:

#### Automated Verification:

- Trigger, Files and Calendar tests pass: `npx vitest run nodes/NextcloudFilesTrigger nodes/NextcloudNewsTrigger nodes/NextcloudFiles nodes/NextcloudCalendar`
- Full unit suite passes: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build succeeds: `npm run build`
- Both triggers fire under OAuth2 in the labelled e2e workflow: `gh pr checks <pr>` (check `e2e`)

---

## Testing Strategy

### Unit Tests:

- Per trigger: selector, gating, credential routing for poll and pickers in both modes, missing parameter, scrubbing.
- The reader: execute-context and poll-context signatures.

### Integration Tests:

- E2E: activated polling and pickers under OAuth2 for both triggers.

### Manual Testing Steps:

None: the e2e suite covers the live behaviour.

## Performance Considerations

None in the nodes. The e2e job gains roughly two polling intervals per trigger test (timeout is 20 minutes).

## Migration Notes

None: saved workflows default to `basicAuth`.

## References

- Feature issue: https://github.com/kacpergolasz/n8n-nodes-nextcloud/issues/87
- Prior change: `context/archive/2026-12-20-oauth2-for-files-deck-and-news/plan.md`
- Pattern to copy: `nodes/NextcloudFiles/NextcloudFiles.node.ts`, `test/e2e/files-oauth2.e2e.test.ts`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: OAuth2 on both polling triggers

#### Automated

- [x] 1.1 Trigger, Files and Calendar tests pass — 054206c
- [x] 1.2 Full unit suite passes — 054206c
- [x] 1.3 Lint passes — 054206c
- [x] 1.4 Safety lint passes — 054206c
- [x] 1.5 Build succeeds — 054206c
- [x] 1.6 Both triggers fire under OAuth2 in the labelled e2e workflow — 2e5ff5b
