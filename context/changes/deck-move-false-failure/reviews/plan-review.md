<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Card Move False Failure

- **Plan**: `context/changes/deck-move-false-failure/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-23
- **Verdict**: SOUND
- **Findings**: 0 critical, 3 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding

8/8 paths ✓ (`apiResult.ts`, `apiResult.test.ts`, `DeckCard.repository.ts`, `DeckCard.repository.test.ts`, `openapi.md`, `action-responses.e2e.test.ts`, e2e `README.md`, `authWiring.test.ts`), symbols ✓ (`parseEmpty`, `emptyResponseSchema`, `reorderCard`, `cardMove`, `liveCard`, client `'' → undefined` in `deck.client.ts:211`, `news.client.ts:227`, `files.client.ts:250`), brief↔plan ✓, Progress↔Phase ✓.

Verification (inline): no test outside `nodes/shared/test/apiResult.test.ts` depends on `parseEmpty` rejecting arrays; the only non-client caller (`FilesShare.repository.ts:322`) passes an unwrapped OCS `data`. Upstream Deck reply shapes confirmed from `CardApiController`, `BoardApiController`, `StackApiController`, `CardService`, `BoardService`, `AssignmentService`, `StackService`.

## Findings

### F1 — e2e feeds raw bodies to `parseEmpty` unlike the clients do

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2 — Raw Deck replies + helper assertion
- **Detail**: The e2e `raw()` helper keeps an empty body as `''` and the share-delete reply as the full OCS envelope, while the production clients map `''` → `undefined` and `FilesShare` unwraps `data`. Asserting `parseEmpty(raw.body)` would fail on a string the node never sees (or pass on a shape it never sees) — not the production path (Q1).
- **Fix**: Normalise each raw body the way the clients do (one helper in the test) before calling `parseEmpty`; plan text updated.
- **Decision**: FIXED

### F2 — Node-run Deck fixture not specified

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 — Move through the node
- **Detail**: The raw-HTTP section deletes its card, stack and board, so the node chain needs its own board/stacks/card; the plan named only the step, and omitted the `board` parameter Move requires.
- **Fix**: State a separate raw-REST fixture for the node run and list the Move parameters; plan text updated.
- **Decision**: FIXED

### F3 — e2e check needs the `e2e` label and the app store

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 — Success Criteria
- **Detail**: `.github/workflows/e2e.yml` runs on PRs only with the `e2e` label, and Docker is not available to the agent; without the label criterion 2.2 is silently "skipping". The README also notes Deck needs the app store reachable.
- **Fix**: Success criterion says the implementer adds the label and reports blocked (factory §7) if Deck cannot install; plan text updated.
- **Decision**: FIXED

### F4 — String bodies on `json: false` WebDAV writes

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 — Shared result helper
- **Detail**: Files WebDAV writes use `json: false`; a server that returns a non-empty text body on 201/204 would still fail as "not JSON". Nextcloud sends empty bodies there and the client maps `''` → `undefined`, so no case is known.
- **Fix**: None now.
- **Decision**: SKIPPED — no known server sends such a body; no rule requires guarding a hypothetical.
