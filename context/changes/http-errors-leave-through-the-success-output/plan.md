# HTTP errors leave through the error output — Implementation Plan

## Overview

With **On Error → Continue (using error output)**, an operation that fails with an HTTP status leaves through the success output in all four action nodes (#193). Change the failed item's shape so n8n routes it to the error output, and keep the status code under `details`.

## Current State Analysis

- Calendar, Deck, Files and News each build the same item in the `catch` of `execute` when `continueOnFail()` is true: `{ json: { error, statusCode? }, pairedItem }` (`nodes/NextcloudCalendar/NextcloudCalendar.node.ts:153`, `nodes/NextcloudDeck/NextcloudDeck.node.ts:200`, `nodes/NextcloudFiles/NextcloudFiles.node.ts:201`, `nodes/NextcloudNews/NextcloudNews.node.ts:236`).
- n8n's `handleNodeErrorOutput` (`packages/core/src/execution-engine/workflow-execute.ts` in n8n, read on 2026-12-31) routes an item to the error output when `item.error` is set, or `json.error` is set and every key of `json` is one of `error`, `message`, `details`. `statusCode` breaks the second rule.
- On the error output, n8n merges the paired input item's `json` under the node's `json`.
- Tests expect the old shape in `NextcloudCalendar.operations.test.ts` and `NextcloudFiles.operations.test.ts`. No test checks an HTTP error item for Deck or News.
- The triggers have no `continueOnFail` branch.

## Desired End State

A failed item in any of the four action nodes is `{ error: <message>, details: { statusCode } }`, or `{ error: <message> }` when there is no status code. With "Continue (using error output)" it leaves through the error output. A unit test per node pins the exact shape, and a live n8n test proves the routing.

### Key Discoveries:

- The thrown `NodeApiError` path (On Error = Stop) is separate and already correct.
- `nodes/shared/` already holds code used by all four nodes (`scrubSecrets.ts`, `parse.ts`).
- `test/e2e/oauth2.ts` has `appNode`, `runWorkflow` and a Basic Auth credential. Its `outputs()` reads only `main[0]`, so the new test reads `main[1]` from `execution.data.resultData.runData`.
- E2E needs Docker, which the agent host does not have. It runs in the `E2E` GitHub workflow when the PR has the `e2e` label.

## What We're NOT Doing

- The Calendar message "Event not found (404)" for a missing calendar: #196.
- The wider matrix of error replies and input guards: #173.
- No change to error messages, to the thrown `NodeApiError`, or to the triggers.
- No `item.error` object and no extra `statusCode` field kept for compatibility.

## Implementation Approach

One function in `nodes/shared/` builds the failed item, and the four `catch` blocks call it. The shape rule then lives in one place.

## Design Pattern

**Pattern**: none. A plain shared function is enough.

**Why here**: four identical branches must follow one external rule. One function stops them from drifting apart.

**Already used in**: `nodes/shared/scrubSecrets.ts` (shared function called by all four nodes).

| ID | What the finished code must show | Checked by |
| --- | --- | --- |
| D1 | Only `nodes/shared/errorOutputItem.ts` builds the `continueOnFail` item; no action node writes `error:` or `statusCode` into `json` itself | Review of phase 1 |

## Phase 1: Failed items take the error output

### Overview

Shared builder, four nodes, unit tests, live routing test and changelog.

### Changes Required:

#### 1. Shared error item

**File**: `nodes/shared/errorOutputItem.ts` (new)

**Intent**: Build the item a node returns for a failed input when it continues on fail.

**Contract**: Takes the message, the optional status code and the item index; returns `INodeExecutionData` with `json: { error, details?: { statusCode } }` and `pairedItem: { item }`. `details` is absent when there is no status code. No other keys in `json`.

#### 2. Action nodes

**File**: `nodes/Nextcloud{Calendar,Deck,Files,News}/Nextcloud*.node.ts`

**Intent**: Replace each inline item in the `continueOnFail()` branch with the shared builder.

**Contract**: Message and status code are computed as today; the thrown path is untouched.

#### 3. Unit tests

**File**: the four `*.operations.test.ts` files

**Intent**: Pin the exact item for an HTTP error through `execute` in every node, and update the tests that expect `{ error, statusCode }`.

**Contract**: Exact equality on `json` (not `toMatchObject`), run through `runExecute`. Each node covers one HTTP error; an error without a status code is covered once and has only `error`.

#### 4. Live routing test

**File**: `test/e2e/error-output.e2e.test.ts` (new)

**Intent**: Run one failing request per action node in real n8n with `onError: continueErrorOutput` and prove where the item goes.

**Contract**: Basic Auth; for each node the success output is empty and the error output holds one item with `error` and `details.statusCode`. Each case uses a resource that does not exist.

#### 5. Changelog

**File**: `CHANGELOG.md`

**Intent**: Under `[Unreleased]` → `Fixed`, say failed items now take the error output, and that expressions reading `$json.statusCode` must read `$json.details.statusCode`.

**Contract**: One entry naming all four nodes.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including the exact error item for each of the four nodes: `npm test`
- Lint and safety lint pass: `npm run lint && npm run lint:safety`
- Build passes: `npm run build`
- Live routing test passes in the `E2E` workflow (PR label `e2e`)

---

## Testing Strategy

Unit tests pin the shape; the live test proves n8n's routing of it, which unit tests cannot. There are no manual steps.

## Migration Notes

With **On Error → Continue** (regular or error output), the status code moves from `statusCode` to `details.statusCode`.

## References

- Issue: #193; related #173, #196
- Similar implementation: `nodes/shared/scrubSecrets.ts`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Failed items take the error output

#### Automated

- [x] 1.1 Unit tests pass, including the exact error item for each of the four nodes: `npm test` — 77517cd
- [x] 1.2 Lint and safety lint pass: `npm run lint && npm run lint:safety` — 77517cd
- [x] 1.3 Build passes: `npm run build` — 77517cd
- [x] 1.4 Live routing test passes in the `E2E` workflow (PR label `e2e`) — 77517cd
