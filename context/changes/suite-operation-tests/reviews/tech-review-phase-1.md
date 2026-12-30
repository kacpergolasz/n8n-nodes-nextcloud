<!-- TECH-REVIEW-REPORT -->
# Technical Review: Operation Tests Through `execute` Implementation Plan

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 1 of 4, including the plan review's fixes (`plan...p1-review`)
- **Date**: 2026-12-30
- **Verdict**: REJECTED as built; F1–F7 fixed here, F8 and F9 deferred
- **Findings**: 0 critical, 9 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | FAIL |
| Correctness | WARNING |
| Conventions | PASS |

## Change checks

Both `change-checks` jobs passed. The phase PR (#169) had one `LOOK`:

- **LOOK** "this change edits the checks themselves": `.github/workflows/e2e.yml`. Read by hand by two
  reviewers. Schedule, labelled PR and default dispatch still run the full `npm run test:e2e`. Only a
  dispatch with `record_replies=true` runs the recorder alone, so a green run of that kind does not
  mean e2e passed. No new trigger, permission or secret.

The review PR (#170) reported `Change checks: OK` before these fixes.

## Findings

### F1 — Test parameters were not tied to the node description

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM
- **Dimension**: Tests
- **Location**: nodes/shared/test/executeHarness.ts (`runExecute`, `runPoll`)
- **Detail**: Renaming `hexColor`, `stackFilter`, `clearDueDate` or the card option `getAll` breaks the node in n8n; every test still passed.
- **Fix**: The harness rejects a test parameter, static option value or collection field that the description does not declare.
- **Decision**: FIXED

### F2 — Expected output was computed with the production schema

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Tests
- **Location**: nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts (`parsed*`)
- **Detail**: A field dropped from a Deck schema vanished from both sides. Dropping `order` (stack) or `done` (card) passed.
- **Fix**: One board, stack and card output is also compared field by field with the raw reply. This exposed F9.
- **Decision**: FIXED

### F3 — `archived: false` was never exercised

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Tests
- **Location**: nodes/NextcloudDeck/resources/board/update.ts:37
- **Detail**: `if (additionalFields.archived)` passed all tests, so a board could not be unarchived.
- **Fix**: A board update item unarchives an archived board.
- **Decision**: FIXED

### F4 — Poll and picker strictness tests could not fail

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Tests
- **Location**: nodes/shared/test/harness.test.ts
- **Detail**: Two tests named extra requests but made none. Removing the strict check from `runPoll` or `runListSearch` passed.
- **Fix**: Extra request, unconsumed reply and unknown parameter cases for both runners.
- **Decision**: FIXED

### F5 — A test's `authentication` value was ignored

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Correctness
- **Location**: nodes/shared/test/executeHarness.ts (`getNodeParameter`)
- **Detail**: The harness answered `basicAuth` before reading the item, so an OAuth2 case would silently test Basic Auth.
- **Fix**: The test's value wins; `basicAuth` is the default.
- **Decision**: FIXED

### F6 — A harness violation was lost when the node threw its own error

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Correctness
- **Location**: nodes/shared/test/executeHarness.ts (`runExecute`, `runPoll`, `runListSearch`)
- **Detail**: A node that rewraps the error could make a loose `.rejects.toThrow()` pass for the wrong reason.
- **Fix**: The first violation is rethrown in place of the node's error.
- **Decision**: FIXED

### F7 — `returnJsonArray` added a `pairedItem` n8n does not add

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Correctness
- **Location**: nodes/shared/test/executeHarness.ts (`createHelpers`)
- **Detail**: The Files Trigger tests of phase 3 would assert output that production never emits.
- **Fix**: Same shape as n8n: no `pairedItem`, and existing `json` is not wrapped again.
- **Decision**: FIXED

### F8 — Error replies and input guards are untested

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM
- **Dimension**: Tests
- **Location**: nodes/NextcloudDeck/ (delete, move, `execute` error handling, create guards)
- **Detail**: A refused delete reporting success, or removed input guards, pass the suite. The plan leaves a per-operation error matrix out of scope.
- **Fix**: Follow-up #173 (profile S2).
- **Decision**: DEFERRED (#173)

### F9 — A label's null `cardId` is output as 0

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Correctness (production code, older than this change)
- **Location**: nodes/NextcloudDeck/repositories/DeckBoard.repository.ts:33, DeckCard.repository.ts:28
- **Detail**: `z.union([z.coerce.number(), z.null()])` coerces `null` to `0`.
- **Fix**: Own issue; this change touches no production code. Skipped test with `TODO(#172)`; `labels` is left out of the raw-reply comparison until then.
- **Decision**: DEFERRED (#172)

### F10 — Minor gaps

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Security / Tests
- **Location**: several
- **Detail**: `e2e.yml` interpolates the boolean input into the shell and uploads fixtures even when recording fails partway (the job is still red). An explicit `undefined` fallback in `getNodeParameter` is not treated as missing. The `getStacks` error path, unused binary helpers and the card move output (#118) are unasserted.
- **Fix**: None now. No rule behind them; the helpers and the fallback matter only when phases 3 and 4 use them.
- **Decision**: SKIPPED
