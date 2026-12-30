<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Operation Tests Through `execute`

- **Plan**: `context/changes/suite-operation-tests/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-30
- **Verdict**: REVISE → SOUND after fixes
- **Findings**: 0 critical, 4 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding

- **Paths: 10/10 ✓.** Checked the three Deck repository tests, the News and Files tests to
  delete or keep, `getAll.test.ts`, `eventUpdate.test.ts`, `test/e2e/http.ts`, `e2e.yml` and
  `nodes/shared/test/`.
- **Symbols: 5/5 ✓.** `setSnapshot` at `pollDirectory.ts:272`, `parseEmpty` in
  `DeckCard.repository.ts`, the "not supported" check at `NextcloudDeck.node.ts:188`,
  `raw()` and `E2E_EVIDENCE` in the e2e test, and `assertSameOrigin`.
- **brief↔plan ✓.**
- **Progress↔Phase ✓.** 4 phases; the criteria and rows match (9 / 7 / 7 / 7); no checkboxes
  outside Progress.
- **Design pattern rows ✓.** D1–D3 each have an ID'd bullet under the phases' Automated
  Verification.
- **Line references.** The Deck test line numbers were stale, which F3 fixes.

**Architectural Fitness: PASS.** Design pattern `none` fits the guide. The change builds no
production structure; the helper is test setup that gathers mocks the suite already has
(`NextcloudDeck.execute.test.ts:14`). D1–D3 are facts a reviewer can point at.

**Codebase verification** (one sub-agent):
- **Dispatch inputs: confirmed.** GitHub runs a `workflow_dispatch` with `--ref` from that
  ref's workflow file and validates inputs against it, so an input that exists only on the
  branch works. The fallback label stays in the brief.
- **Harness context surface: contradicted** (F1).
- **Favicon in the e2e stack: unclear** (F2).
- **#122 expected shape: partly undecided** (F4).
- **Deletion list: partly contradicted** (F3).

## Findings

### F1 — Harness contract misses part of the n8n context the nodes call

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Critical Implementation Details — Harness contract
- **Detail**: The contract listed only `getInputData`, `getNodeParameter`, the credentials
  and the HTTP and binary helpers. The code also calls:
  - `continueOnFail` (`NextcloudDeck.node.ts:200` and the other nodes);
  - `getNode` (every NodeOperationError and NodeApiError);
  - `getCurrentNodeParameter` (Deck `getStacks.ts:13`, News `getFeeds.ts:13`);
  - for poll, `logger.debug` and `helpers.returnJsonArray` (`pollDirectory.ts:256,278`).

  listSearch also calls `getNodeParameter` in the load-options form `(name, fallback,
  options)`, so credentials pass `0` as the fallback
  (`shared/nextcloudCredentials.ts:143`). Files `getFolders` reads `resource`/`operation`
  with no index (`getFolders.ts:33-34`). Phase 1 would have hit all of these mid-build.
- **Fix**: List the full context surface, add `currentParams` to `runListSearch`, and
  specify the load-options `getNodeParameter` fake.
- **Decision**: FIXED. Fix now (WARNING, one clear fix, LOW impact).

### F2 — News favicon may not exist in the e2e stack

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 2 §1 — News fixtures
- **Detail**: The e2e feed is a static RSS file in the Nextcloud web root whose channel links
  to `http://localhost/` (`action-responses.e2e.test.ts:70-80`). Nothing defines a favicon,
  so `/favicon/{hash}` may answer 404 or empty. The plan assumed "the favicon bytes" could
  simply be recorded.
- **Fix**: The recorder writes a small PNG into the web root next to the feed and points
  the channel at it. It fails unless the reply is 200 with a non-empty `image/*` body.
  - Strength: The fixture stays real, and a missing icon fails loudly at recording time.
  - Tradeoff: One more file written into the container.
  - Confidence: MED. Whether News picks the icon from the channel link or from
    `/favicon.ico` is not verified; the plan allows either.
  - Blind spot: How News 27.x discovers favicons, not read in its source.
- **Decision**: FIXED. Fix now (WARNING, one clear fix, MEDIUM impact).

### F3 — The delete list includes failure-path tests, with stale line numbers

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Current State Analysis; Phase 1 §4, Phase 2 §3, Phase 3 §4
- **Detail**: Some tests listed as "canned-only" cover error paths that a happy-path
  operations test does not reach:
  - NewsFolder :40 (unknown envelope) and :69 (empty create envelope);
  - FilesShare :85-107 (OCS failure inside HTTP 200);
  - FilesFolder :88-101 (client error);
  - itemGetAll :220-242 (empty list).

  The Deck line numbers were also wrong: createBoard is at :110, not ~:111; getCard at :82,
  not ~:210; createStack at :32, not ~:260.
- **Fix**: Move these to a "keep" list. Name the exact cases to delete with current line
  ranges, including the `reorderCard` stub at :62-80.
- **Decision**: FIXED. Fix now (WARNING, one clear fix).

### F4 — #122 does not define the empty Get Many output

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §3 — Known bugs
- **Detail**: The "correct expectation" for the skipped #122 cases is unknown. The issue
  says an empty Get Many succeeds, but its output shape is decided in #54, which is open
  and proposes an envelope. A skipped test that guesses the shape would fail for the wrong
  reason when unskipped.
- **Fix**: The #122 skipped cases assert only that the item does not fail, and the TODO
  says the shape waits on #54. The #118 case asserts `{id, stackId, order, moved:true}`
  (`card/move.ts:29`).
- **Decision**: FIXED. Fix now (WARNING, one clear fix).

### F5 — Password-policy app state on the e2e server is unrecorded

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 3 §1 — Files fixtures
- **Detail**: `globalSetup.ts:17-19` only enables Deck and News. `password_policy` ships
  enabled by default, so the recorder will most likely see pass/fail, not the fail-open
  404. The lesson *Password-policy validate* keeps "could not read" separate from "policy
  verdict".
- **Fix**: The recorder writes the case it saw into the fixture header. The fail-open 404
  stays covered by `validateSharePassword.test.ts`.
- **Decision**: FIXED. One sentence, backed by the lessons rule.
