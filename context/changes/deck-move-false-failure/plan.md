# Card Move False Failure Implementation Plan

## Overview

Deck **Card → Move** reports an error after Deck has already moved the card, because the
repository checks the reply body with `parseEmpty`, which only accepts an *empty* array, and
Deck answers a reorder with the list of reordered cards. A workflow that retries on error then
moves the card again. This plan makes every write whose reply body the node discards treat any
JSON reply as an acknowledgement, proves it with a realistic unit test, and adds live e2e
coverage for Move plus a recorded check of every other body-discarding Deck write.

Complexity: **LOW**. One shared helper and one repository are touched, the fix shape is
settled by profile rules Q6/Q7, and the remaining work is tests and docs. Design pattern: `none`
(stays in the existing Repository pattern). Decisions examined: 4
(fix scope, Move output, string replies, e2e scope), all answered from the profile (resolved
PR threads Q1–Q4).

## Current State Analysis

- `reorderCard` (`nodes/NextcloudDeck/repositories/DeckCard.repository.ts:254`) returns
  `parseEmpty(await client.put(.../reorder, …))`.
- `parseEmpty` (`nodes/shared/apiResult.ts:48`) validates the body against
  `emptyResponseSchema` (`apiResult.ts:26-31`): `undefined | null | [] (length 0) | object`.
  A non-empty array or any string fails with a raw `ZodError`.
- Upstream Deck (`lib/Controller/CardApiController.php` `reorder`) returns
  `CardService::reorder(...)`, which returns `array_values($result)` — a JSON **list of cards**
  (`lib/Service/CardService.php` `reorderCards`). So every successful Move is reported as an
  error by `unwrapResult` in `nodes/NextcloudDeck/resources/card/move.ts:20`.
- The unit test (`nodes/NextcloudDeck/test/DeckCard.repository.test.ts:62-80`) mocks an
  `undefined` reply, which hides the bug. `nodes/shared/test/apiResult.test.ts:55-57` pins the
  buggy behaviour ("rejects a non-empty array body"). No recorded reason for the `length(0)`
  restriction exists in `context/` or git history (introduced as a copy in 700116d).
- The live e2e suite (`test/e2e/action-responses.e2e.test.ts`) covers News and Files
  body-less writes (raw HTTP + through the nodes) but no Deck write; `deck-oauth2.e2e.test.ts`
  only covers board create/get.

### Audit of the other writes that use `parseEmpty` (issue criterion 3)

Checked against the upstream Deck controllers/services (`nextcloud/deck` default branch) and the
live News/Files evidence already in `action-responses.e2e.test.ts`:

| Repository op | Upstream reply | Passes today? |
|---|---|---|
| Deck `reorderCard` | `Card[]` (list) | **No — the bug** |
| Deck `deleteCard`, `archiveCard`, `unarchiveCard`, `assignLabel`, `removeLabel` | `Card` object | Yes |
| Deck `unassignUser` | `Assignment` object | Yes |
| Deck `deleteStack` | `Stack` object | Yes |
| Deck `deleteBoard`, `restoreBoard`, `cloneBoard` | `Board` object | Yes |
| Deck `updateAclRule` / `deleteAclRule` | `Acl` object / `null` | Yes |
| News folder/feed/item writes | `[]` or `null` (live-recorded) | Yes |
| Files share delete | OCS `data: []` (unwrapped) | Yes |
| Files WebDAV PUT/DELETE/MOVE/COPY/MKCOL | empty body; `FilesClient` maps `''` → `undefined` (`files.client.ts:250`) | Yes |

Only reorder breaks today, but every object-shaped pass above depends on upstream never
switching to a list — the same class of failure. The fix therefore goes into the shared helper.

## Desired End State

- Move succeeds when Deck replies with a non-empty list of cards; the node output is unchanged
  (`{ id, stackId, order, moved: true }`).
- `parseEmpty` acknowledges any JSON-shaped success body (undefined, null, boolean, number,
  array of any length, object). It still fails on a **string** body (a non-JSON page where JSON
  was expected — e.g. a proxy or login page), with a message that says the reply could not be
  read and the action may already have been applied, instead of a raw ZodError dump.
- Unit tests use a realistic reorder reply (a list of cards built from the existing `liveCard`
  fixture). The live e2e suite runs Move through the node and records the raw reply of every
  body-discarding Deck card/stack/board write, asserting each is acknowledged by the production
  `parseEmpty`.
- Deck API notes document that reorder answers with a list of cards.

### Key Discoveries:

- `nodes/shared/apiResult.ts:26-31` — `z.array(z.unknown()).length(0)` is the root cause.
- `nodes/shared/test/apiResult.test.ts:55-62` — tests pin the buggy array rule and the string rule.
- `nodes/NextcloudDeck/test/DeckCard.repository.test.ts:4-25` — `liveCard` fixture to reuse for
  the realistic reply.
- `nodes/NextcloudFiles/files.client.ts:250` — Files already maps an empty WebDAV body to
  `undefined`, so WebDAV writes never reach `parseEmpty` as a string.
- `test/e2e/action-responses.e2e.test.ts` — raw-HTTP recording + node-chain pattern to extend.
- `test/e2e/README.md` — e2e is not part of `npm test`; CI runs it on PRs labelled `e2e`.
- `context/foundation/lessons.md` "Password-policy validate" — parse outcome ≠ domain verdict;
  password validation has its own parser and is not touched here.

## What We're NOT Doing

- Not returning the moved card (or the reordered list) from Move — output stays as today (A8).
  Exposing it is a possible follow-up, not part of this bug fix (S2).
- Not renaming `parseEmpty` (≈30 call sites); its JSDoc is updated to say what it now means.
- Not changing `parseWith` users or any entity schema.
- Not adding ACL update/delete to the live e2e (needs a second Nextcloud user); covered by the
  source audit above and the widened helper.
- Not adding retry or idempotency logic to Move.

## Implementation Approach

Fix at the shared boundary, not per operation: the node discards these bodies, so their shape
must not decide success (profile Q6 — tolerant inbound; Q7 — a parse problem is not a domain
verdict). Keep one guard: a string body on a JSON request means the reply could not be read,
so it stays an error, but with an honest message. Then pin the behaviour with realistic unit
tests (Phase 1) and live evidence (Phase 2).

## Design Pattern

**Pattern**: `none` — the fix stays inside the Repository pattern the suite already uses: each
`*.repository.ts` owns the calls for one kind of record and checks what comes back, and the
shared result helper (`nodes/shared/apiResult.ts`) is the one place that decides what counts as
a successful reply.

**Why here**: the bug is one wrong rule in that shared helper (`length(0)`), not a missing
structure. Changing the rule where it lives fixes every caller at once; no new module, wrapper
or per-operation schema is needed.

**Already used in**: `nodes/NextcloudDeck/repositories/DeckCard.repository.ts:13` (and every
other repository) import `parseEmpty` / `parseWith` from `nodes/shared/apiResult.ts:33-58`.

Failure handling: the only failure-table entry that applies is **Retry**, and it argues against
any change here: Move is not safe to repeat (a second reorder moves the card again), so the fix
removes the false error that triggers user retries instead of adding retries.

| ID | What the finished code must show | Checked by |
| --- | --- | --- |
| D1 | `reorderCard` still returns `parseEmpty(...)`; no reorder-specific reply schema exists | Review of phase 1 |
| D2 | `parseEmpty` returns success for a non-empty array of cards; this test fails on the old `length(0)` rule | Phase 1 automated: `npm test` |
| D3 | A string reply fails with a message that says the reply was not JSON and the action may have been applied, and does not contain the body text | Phase 1 automated: `npm test` |
| D4 | Card → Move through `NextcloudDeck.execute` with a list-of-cards reply returns `moved: true` and sends exactly one PUT | Phase 1 automated: `npm test` |

## Critical Implementation Details

- **Tests must fail without the fix.** CI's `change-checks` job (`scripts/change_checks.py`)
  flags changed tests that also pass on the base commit. The D2 and D4 tests must use a
  list-of-cards reply so they fail against the old `length(0)` rule.
- **One n8n login for the whole e2e run.** Since `b0dfcf8` the suites share the owner session from
  `test/e2e/globalSetup.ts` (n8n allows 5 logins a minute). Phase 2 extends the existing
  `setupOAuth2Suite` in `action-responses.e2e.test.ts`. It does not add a new suite setup or
  login.

## Phase 1: Acknowledge any JSON reply on body-discarding writes

### Overview

Widen `parseEmpty`, make its failure message honest, and replace the mocks that hid the bug
with realistic replies.

### Changes Required:

#### 1. Shared result helper

**File**: `nodes/shared/apiResult.ts`

**Intent**: Accept any non-string success body in `parseEmpty`; fail only on a string body,
with a readable error. Update the module and schema doc comments: the helper is for writes
whose reply the node discards, and it names Deck reorder's card list as an example.

**Contract**: `parseEmpty(result: Maybe<unknown>): Maybe<null>` — signature unchanged.
`success: false` passes through unchanged. Success body `undefined | null | boolean | number |
unknown[] | Record<string, unknown>` → `{ success: true, response: null }`. String body →
`{ success: false, error }` where the message states that Nextcloud's reply was not JSON and the
action may already have been applied (no body contents echoed, to keep secrets/HTML out of
errors — X2).

#### 2. Helper unit tests

**File**: `nodes/shared/test/apiResult.test.ts`

**Intent**: Replace "rejects a non-empty array body" with acceptance of a non-empty array (a
list of card-like objects); add boolean/number acceptance; keep string rejection and assert the
new message and that the body text is not in it.

**Contract**: `describe('parseEmpty')` cases.

#### 3. Deck reorder repository and test

**File**: `nodes/NextcloudDeck/repositories/DeckCard.repository.ts`,
`nodes/NextcloudDeck/test/DeckCard.repository.test.ts`

**Intent**: Keep `reorderCard` on `parseEmpty`; add a doc line that Deck answers with the
reordered cards, which the node discards. In the test, mock the reply as a list of two cards
built from `liveCard` and assert `{ success: true, response: null }` in addition to the
existing URL/body assertion.

**Contract**: `reorderCard(client, ReorderCardOptions): Promise<Maybe<null>>` — unchanged.

#### 4. Move through the node (execute test)

**File**: `nodes/NextcloudDeck/test/cardMove.test.ts` (new)

**Intent**: Run `NextcloudDeck.execute` for resource `card`, operation `move` with
`continueOnFail: false`, stubbing only `helpers.httpRequestWithAuthentication` to return a list of
cards, and assert the node returns `{ id, stackId, order, moved: true }` and that exactly one
PUT went to `/boards/{b}/stacks/{dest}/cards/{c}/reorder` — the production path from node
parameters through `cardMove`, `DeckClient` and `unwrapResult` (Q1).

**Contract**: build the context like `createExecuteContext` in
`nodes/NextcloudDeck/test/NextcloudDeck.execute.test.ts:14` plus the helper stub pattern in
`nodes/NextcloudDeck/test/authWiring.test.ts`; resource-locator parameters (`toStack`, `cardId`)
are given in the shapes `resolveStackFromInput` / `resolveCardId` accept.

> Note (feature review, 2026-12-31): after the rebase onto `main` @ 4a4002a, these tests live in
> `nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts` (the execute harness `main` added
> in c556c6f). The `TODO(#118)` case there is unskipped and runs on the recorded live reorder
> reply (`test/fixtures/replies/deck/card.reorder.json`). The non-JSON failure case moved next to
> it, and `cardMove.test.ts` was removed. D4 is checked by those two cases.

#### 5. Deck API notes

**File**: `nodes/NextcloudDeck/context/api/documentation/openapi.md`

**Intent**: In the Cards table, change reorder's success response from `200` to
`200: array of Card (all cards of the destination stack)`; extend Implementation note 2 with one
sentence that the node discards this reply and treats any JSON body as success.

**Contract**: Cards table row for `.../reorder` (line ~106) and Implementation note 2 (line ~55).

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build passes: `npm run build`
- CI `ci.yml` checks green on the phase PR
- D2: `parseEmpty` accepts a non-empty card list (fails on the old rule): `npm test`
- D3: a string reply fails with the "not JSON, may have been applied" message without the body: `npm test`
- D4: Card → Move with a card-list reply returns `moved: true` and sends one PUT: `npm test`
- CI `change-checks` job green on the phase PR (no changed test that passes without the change)

#### Manual Verification:

None: the reply shape is proven live in Phase 2 instead of by hand.

**Implementation Note**: Phase 1 alone fixes the bug; Phase 2 adds the live proof.

---

## Phase 2: Live e2e coverage for Move and Deck writes

### Overview

Extend the live suite so Move and the other body-discarding Deck writes run against a real Deck
app, and assert the recorded replies with the production helper.

### Changes Required:

#### 1. Raw Deck replies + helper assertion

**File**: `test/e2e/action-responses.e2e.test.ts`

**Intent**: Add a Deck fixture (board via REST with its default labels, two stacks, cards) and
record the raw replies of: card reorder into the other stack, archive, unarchive, assignLabel,
removeLabel, assignUser then unassignUser (admin), card delete, stack delete, board clone,
board delete, board undo_delete. Assert every recorded reply (News, Files and Deck) is 2xx and
is acknowledged by the production `parseEmpty` (import from `nodes/shared/apiResult`), and that
the reorder reply is a non-empty array (documents why the bug existed). Feed each body to
`parseEmpty` the way the clients do: the e2e `raw()` helper keeps an empty body as `''`, while
`DeckClient`/`NewsClient`/`FilesClient` map `''` to `undefined` (`deck.client.ts:211`), and the
Files share-delete body must be the OCS `data` (as `FilesShare.repository.ts:322` unwraps it), not
the whole envelope. Apply that mapping in one small helper in the test, not per reply. Update the reply-count
assertion and the file's top comment to include Deck.

**Contract**: `replies` map keys gain `deck …` entries; new `it('should acknowledge every
recorded reply with parseEmpty')`. Clean up the boards it creates.

#### 2. Move through the node

**File**: `test/e2e/action-responses.e2e.test.ts`

**Intent**: Create a separate Deck fixture for the node run (board, two stacks, one card over raw
REST — the raw-HTTP fixture is consumed by its deletes), add a `Card move` step (resource `card`,
operation `move`, board, card, destination stack, order 0) to the Basic Auth node chain, assert it succeeds with `moved: true`, then read the card
back over raw HTTP and assert its `stackId` is the destination stack.

**Contract**: `it.each` list gains `'Card move'`; new `it('should have moved the card on the
server')`.

#### 3. e2e README

**File**: `test/e2e/README.md`

**Intent**: Update the `action-responses.e2e.test.ts` row to mention Deck writes and Move.

**Contract**: "What is here" table row.

### Success Criteria:

#### Automated Verification:

- Unit tests, lint, safety lint and build still pass: `npm test && npm run lint && npm run lint:safety && npm run build`
- e2e suite passes in CI: `e2e` workflow on the phase PR — runs `npm run test:e2e`. The workflow
  runs only when the PR carries the `e2e` label, so the implementer adds it (`gh pr edit <pr>
  --add-label e2e`); if the app store is unreachable and Deck cannot install, report blocked
  per factory §7 rather than dropping the check.
- CI `ci.yml` and `change-checks` jobs green on the phase PR

#### Manual Verification:

None: the live run is automated in CI (Docker is not available to the agent locally).

---

## Testing Strategy

### Unit Tests:

- `parseEmpty`: undefined, null, `{}`, `[]`, non-empty array, boolean, number → success;
  string → failure with the "not JSON, may have been applied" message, body not echoed;
  `success: false` passes through.
- `reorderCard`: realistic list-of-cards reply → `{ success: true, response: null }`; URL path
  carries the destination stack.
- Execute: Card → Move with a list-of-cards reply returns `moved: true` and sends one PUT.

### Integration Tests:

- Live: raw replies of all body-discarding Deck card/stack/board writes, News and Files actions
  are acknowledged by `parseEmpty`; Move through the node succeeds and the card is in the
  destination stack afterwards.

### Manual Testing Steps:

1. Optional smoke: in n8n, run Deck Card → Move against a real board and check the card moved
   once and the node shows no error.

## References

- Issue: #118
- Upstream: `nextcloud/deck` `lib/Controller/CardApiController.php` (`reorder`),
  `lib/Service/CardService.php` (`reorder`, `reorderCards` → `array_values($result)`)
- Pattern: `test/e2e/action-responses.e2e.test.ts` (raw replies + node chain)
- Lessons: `context/foundation/lessons.md` (parse outcome vs verdict)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Acknowledge any JSON reply on body-discarding writes

#### Automated

- [x] 1.1 Unit tests pass: `npm test` — 63f4415
- [x] 1.2 Lint passes: `npm run lint` — 63f4415
- [x] 1.3 Safety lint passes: `npm run lint:safety` — 63f4415
- [x] 1.4 Build passes: `npm run build` — 63f4415
- [x] 1.5 CI `ci.yml` checks green on the phase PR — 91d5505
- [x] 1.6 D2: `parseEmpty` accepts a non-empty card list (fails on the old rule) — 63f4415
- [x] 1.7 D3: a string reply fails with the "not JSON, may have been applied" message without the body — 63f4415
- [x] 1.8 D4: Card → Move with a card-list reply returns `moved: true` and sends one PUT — 63f4415
- [x] 1.9 CI `change-checks` job green on the phase PR — 91d5505

### Phase 2: Live e2e coverage for Move and Deck writes

#### Automated

- [x] 2.1 Unit tests, lint, safety lint and build still pass — 7d105ad
- [x] 2.2 e2e suite passes in CI (`e2e` workflow, label `e2e`) — 1958766
- [x] 2.3 CI `ci.yml` and `change-checks` jobs green on the phase PR — 1958766
