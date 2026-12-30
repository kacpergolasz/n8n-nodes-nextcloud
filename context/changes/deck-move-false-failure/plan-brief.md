# Card Move False Failure — Plan Brief

> Full plan: `context/changes/deck-move-false-failure/plan.md`

## What & Why

Deck **Card → Move** reports an error after the card has already moved. The repository checks
the reply with `parseEmpty`, which accepts only an *empty* array, and Deck answers a reorder with
the list of reordered cards. A workflow that retries on error moves the card again (#118).

## Starting Point

`parseEmpty` (`nodes/shared/apiResult.ts`) is used by ~30 writes in Deck, News and Files whose
reply the node discards. An audit against upstream Deck and the live News/Files evidence shows
only reorder replies with a list today; all others reply with an object, `null`, `[]` or nothing.
The unit test mocks `undefined` and the e2e suite has no Deck write, so nothing caught it.

## Desired End State

Move succeeds on Deck's real reply and outputs the same `{ id, stackId, order, moved: true }` as
before. Any body-discarding write treats any JSON reply as success; a non-JSON (string) reply is
still an error, but one that says the reply could not be read and the action may have been
applied. Realistic unit tests and a live e2e run prove it.

## Key Decisions Made

Complexity: **LOW** — one shared helper and one repository change; the fix shape follows from
profile rules; the rest is tests and docs. Design pattern `none`. 4 decisions examined, all
answered from the profile.

| Decision | Choice | Why (1 sentence) | Source |
|---|---|---|---|
| Design pattern | `none` — stay in the existing Repository pattern: one shared helper decides what a successful reply is | The bug is one wrong rule in that helper; fixing it there fixes every caller without new structure. | Plan |
| Fix scope (Q1) | Widen shared `parseEmpty` to accept any JSON body | The node discards the body, so its shape must not decide success; fixes the whole class, not one op (Q6, Q7). | Plan (profile) |
| Move output (Q2) | Unchanged `{ id, stackId, order, moved: true }` | Bug fix keeps existing behaviour; returning the card is a separate idea (A8, S2). | Plan (profile) |
| String replies (Q3) | Still an error, with an honest "could not read, may have been applied" message | A non-JSON page is "could not read", not success, and not a "rejected" verdict (Q7, X2). | Plan (profile) |
| Test scope (Q4) | Unit + execute tests with a card-list reply; live e2e for Move and recorded replies of all body-discarding Deck writes checked by the production helper | Issue asks for live Move coverage and a check of other writes; automated over manual (Q1, Q2). | Plan (profile) |

## Scope

**In scope:**
- `parseEmpty` contract and message; Deck reorder doc comment
- Unit tests (`apiResult`, `DeckCard.repository`, new Move execute test)
- Live e2e: Deck raw replies + Move through the node; Deck API notes and e2e README

**Out of scope:**
- Returning the moved card from Move; renaming `parseEmpty`
- ACL update/delete live coverage (needs a second user; source-audited)
- Retry/idempotency for Move

## Architecture / Approach

Fix at the shared result boundary: `parseEmpty` becomes "acknowledge any JSON success body",
keeping a single guard against string (non-JSON) bodies. Tests move from mocked `undefined` to
realistic replies, and the live suite records what Deck really answers and feeds it through the
same production helper.

## Phases at a Glance

| Phase | What it delivers | Key risk |
|---|---|---|
| 1. Acknowledge any JSON reply | Bug fixed; helper, repository, execute tests; Deck API notes | A caller relying on `parseEmpty` rejecting arrays (none found) |
| 2. Live e2e coverage | Move through n8n + recorded Deck write replies checked by `parseEmpty` | e2e needs the Deck app from the app store; runs only in CI (`e2e` label) |

**Prerequisites:** none; plan rebased onto `main` @ 268efb9 (was 2ee1820).
**Estimated effort:** ~2 short sessions (one per phase).

## Open Risks & Assumptions

- Upstream reply shapes come from reading `nextcloud/deck` source, not a live server; Phase 2
  confirms them live.
- Docker is not available to the agent; Phase 2 is verified only by the CI `e2e` workflow.
- CI's `change-checks` job flags tests that would pass without the change; the new tests use a
  card-list reply so they fail on the old rule.

## Success Criteria (Summary)

- A Move in n8n moves the card once and shows no error.
- No body-discarding write fails on a JSON reply it does not use; tests prove it with real shapes.
