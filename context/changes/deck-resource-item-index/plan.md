# Per-item `resource` / `operation` dispatch guard — Implementation Plan

## Overview

Issue #62 (roadmap **Investigations → Cross-node `resource` parameter index audit**) reports that
`NextcloudDeck.execute` reads `resource` with `getNodeParameter('resource', 0)` while every other
parameter uses the loop index `i`. The audit shows the defect is **already fixed** on `master`. This
plan closes the investigation: it records the audit, adds a guard that keeps every current and future
suite node from reading `resource` / `operation` at a fixed index, adds a behavioural multi-item test
for each node that dispatches on `resource`, and retires the roadmap entry.

## Current State Analysis

Audit of every suite action node `execute()` (2026-12-11, `master` @ `5b08fd0`):

| Node | `resource` read | `operation` read | Notes |
|---|---|---|---|
| `NextcloudDeck` | `getNodeParameter('resource', i)` — `NextcloudDeck.node.ts:86` | index `i` — `:87-90` | Fixed in `dee54d5` (2026-07-19, "split board, stack, and card operations into per-file handlers"), same day as the Bugbot review. |
| `NextcloudFiles` | index `i` — `NextcloudFiles.node.ts:84` | index `i` — `:85` | Was already correct (matches the issue's baseline). |
| `NextcloudNews` | index `i` — `NextcloudNews.node.ts:85` | index `i` — `:86` | Added after the review; correct. |
| `NextcloudCalendar` | not read (single resource `event`, added after the baseline) | index `i` — `NextcloudCalendar.node.ts:113` | No `resource` dispatch, so nothing to fix. |
| Triggers (`NextcloudFilesTrigger`, `NextcloudNewsTrigger`) | — | — | `poll()`, no items loop; out of scope. |

Other fixed-index reads found by `grep getNodeParameter\(.*, 0`:

- `nodes/NextcloudCalendar/GenericFunctions.ts:204,247` — `getNodeParameter('authentication', 0, 'basicAuth')`.
  **Correct as is:** n8n resolves credentials per node, not per item; the parameter is
  `noDataExpression: true` and `getCredentials` runs once before the loop.
- `order` / `offset` reads with default `0` (`Deck stack/create.ts:16`, `card/move.ts:17`, `card/create.ts:24`,
  `News item/getAll.ts:68`) use `itemIndex`; the `0` is the default value. Not affected.

Additional finding: every `resource` property in the suite is declared `noDataExpression: true`
(`NextcloudDeck.node.ts:56`, `NextcloudFiles.node.ts:55`, `NextcloudNews.node.ts:56`,
`NextcloudCalendar.node.ts:91`), and so are the `operation` properties. In the editor the scenario in
the issue (resource driven by an expression per item) cannot be built. The per-item read is still the
correct n8n convention and protects tool/agent callers and future nodes, so the guard is still worth adding.

What is missing:

- No test drives any node's `execute()` with more than one input item, so a regression to index `0`
  would pass CI.
- No lint rule stops a fixed-index read of `resource` / `operation` (the issue scope names
  "future nodes" explicitly).
- `context/foundation/roadmap.md:292-297` still lists the investigation as open (stale doc, profile P2).

## Desired End State

- `npm run lint:safety` (runs in CI, `.github/workflows/ci.yml:33-34`) fails on any
  `getNodeParameter('resource' | 'operation', 0)` under `nodes/**` (production code), so new nodes
  cannot reintroduce the bug.
- CI runs `npm test`. Before this change it only ran lint, safety lint and build
  (`.github/workflows/ci.yml`), so the new tests would not have gated anything.
- Deck, Files and News each have a multi-item `execute()` test proving that item 1 is dispatched on
  item 1's `resource`, not item 0's.
- The roadmap investigation is closed, with the audit outcome and the guard recorded.

Verify: `npm run lint`, `npm run lint:safety`, `npm test`, `npm run build` all pass. Also check the
guard by hand: temporarily change Deck to index `0`; `lint:safety` and the Deck multi-item test
must both fail.

### Key Discoveries:

- `nodes/NextcloudDeck/NextcloudDeck.node.ts:86` already reads `resource` at index `i`; `git log -L`
  shows the fix in `dee54d5`.
- `eslint.safety.config.mjs` is the repo's own stricter overlay for `nodes/**` + `credentials/**`
  (tests ignored), already enforced in CI. Add the new rule there; the default `eslint.config.mjs`
  stays the stock n8n config (n8n Cloud `strict` check).
- The unsupported-combination branches in each `execute()` throw without any HTTP call:
  `Unsupported resource: <x>` (`NextcloudDeck.node.ts:141-145`) and
  `The resource "<r>" with operation "<o>" is not supported.` (`:147-153`). With `continueOnFail()`
  true, both come back as `{ json: { error } , pairedItem }` output items. That makes a multi-item
  test possible without mocking Nextcloud: item 0 = valid resource + unknown operation, item 1 =
  unknown resource. If `resource` were read at index 0, item 1's error message would name item 0's
  resource.
- `getCredentials(this)` runs before the loop in every node, so the fake `IExecuteFunctions` must
  return valid credential data from `getCredentials` (use the shapes already in each node's
  `test/GenericFunctions.test.ts`).

## What We're NOT Doing

- No change to `NextcloudDeck.node.ts` or any other `execute()` body. The bug is already fixed.
- Not changing `authentication` reads at index `0` (node-level, correct).
- No multi-item test for `NextcloudCalendar`. It has no `resource` dispatch, and the lint rule covers
  its `operation` read.
- No refactor into a shared dispatcher or a generic `execute` helper (profile S3).
- Not touching trigger nodes (`poll()`, no item loop).
- Not hardening Calendar's untyped `operation` read (`NextcloudCalendar.node.ts:113` has no
  `parseRequiredString`). It is outside this slice (S2); note it as a nice-to-have only.

## Implementation Approach

One phase, three parts: a static guard (lint), behavioural proof (tests), closed docs (roadmap). The
lint rule is the mechanism that covers future nodes. The tests satisfy profile Q1/Q2: they run the
real `execute()` code path.

## Critical Implementation Details

- **Selector precision.** The `no-restricted-syntax` selector must match only a literal first argument
  `'resource'` or `'operation'` **and** a literal second argument `0`. It must not match
  `getNodeParameter('resource')` with no index (the `ILoadOptionsFunctions` read in
  `nodes/NextcloudFiles/listSearch/getFolders.ts:31-32`, which is legitimate), the `authentication`
  reads, or default-value zeros (`getNodeParameter('order', itemIndex, 0)`). Starting point (not run
  locally, because this host has no Node toolchain):
  `CallExpression[callee.property.name='getNodeParameter'][arguments.0.value=/^(resource|operation)$/][arguments.1.value=0]`.
- **Flat-config rule override.** In ESLint flat config, a rule set in a later block **replaces** the
  same rule's options from earlier blocks. Before adding `no-restricted-syntax`, run
  `npx eslint -c eslint.safety.config.mjs --print-config nodes/NextcloudDeck/NextcloudDeck.node.ts`.
  If the `@n8n/node-cli` base config already sets `no-restricted-syntax`, copy its entries into the
  new rule so none are dropped.
- **Test fake fidelity.** The fake `getNodeParameter(name, index)` must return a value **based on
  `index`** for `resource` / `operation`, and it must throw on an index outside the item range. A fake
  that ignores the index would let the test pass against the bug (profile Q1).

## Phase 1: Guard per-item dispatch and close the investigation

### Overview

Add the lint guard, add multi-item `execute()` tests for Deck, Files and News, and retire the
roadmap investigation.

### Changes Required:

#### 1. Safety lint rule

**File**: `eslint.safety.config.mjs`

**Intent**: Fail CI when production node code reads `resource` or `operation` at a fixed index `0`,
so every current and future suite node dispatches per item.

**Contract**: A new `no-restricted-syntax` entry in the existing `nodes/**` + `credentials/**` block
(tests stay ignored). Its message explains to use the loop index (`i` / `itemIndex`) and cites #62.
Update the file's header comment to list the new ban. Existing `nodes/**` code must produce zero
violations.

#### 2. Multi-item execute tests

**Files**: `nodes/NextcloudDeck/test/NextcloudDeck.execute.test.ts`,
`nodes/NextcloudFiles/test/NextcloudFiles.execute.test.ts`,
`nodes/NextcloudNews/test/NextcloudNews.execute.test.ts` (new)

**Intent**: Prove each node resolves `resource` for every input item separately.

**Contract**: Each test builds a minimal fake `IExecuteFunctions` (`getInputData` → 2 items,
`getNodeParameter` keyed by `(name, index)`, `continueOnFail` → `true`, `getNode`, `getCredentials`
→ valid basic-auth data) and calls `new Nextcloud<X>().execute.call(fake)`. Inputs (3 items):
item 0 = `{ resource: <valid>, operation: 'bogusA' }`, item 1 = `{ resource: <valid>, operation: 'bogusB' }`,
item 2 = `{ resource: 'bogus', operation: 'bogusC' }`. Expected output: three error items, where
`[0]` / `[1]` name `bogusA` / `bogusB` respectively (proves per-item `operation`), `[2].json.error`
contains `Unsupported resource: bogus` (proves per-item `resource`), and `pairedItem` is
`{ item: 0..2 }`. No HTTP mock is needed. If a node's `getCredentials` needs more
context methods, add only those to the fake. Keep the fake local to each test file (three small
copies; no shared helper, S3).

#### 3. CI test step

**File**: `.github/workflows/ci.yml`

**Intent**: Make the test suite part of the CI gate (profile Q4). Without it, the multi-item tests
only run locally.

**Contract**: Add a `Run tests` step (`npm test`) after `Run safety lint`, before `Run build`. No
other workflow changes.

#### 4. Roadmap

**File**: `context/foundation/roadmap.md`

**Intent**: Close the stale investigation (P2).

**Contract**: Under `## Investigations`, change "Cross-node `resource` parameter index audit" to
resolved. Record the audit outcome in 2-4 lines: Deck fixed in `dee54d5`; Files/News/Calendar
correct; `authentication` at `0` is intentional; guard = `lint:safety` rule + multi-item tests;
issue #62. Use the file's existing status convention (`- **Status:** done`, e.g. `roadmap.md:83`), here
`- **Status:** done (2026-12-11, #62)`.

### Success Criteria:

#### Automated Verification:

- Safety lint passes on the current tree: `npm run lint:safety`
- Standard n8n lint passes: `npm run lint`
- All tests pass, including the three new multi-item execute tests: `npm test`
- Build passes: `npm run build`
- CI runs the test suite: `.github/workflows/ci.yml` has a `npm test` step and the PR's CI run shows it passing
- Guard catches a regression: changing `NextcloudDeck.node.ts:86` to index `0` makes `npm run lint:safety`
  fail and makes the Deck multi-item test fail. Revert afterwards and do not commit the change. Record
  the evidence in the PR body.

#### Manual Verification:

None. The issue's scenario (expression-driven `resource`) cannot be built in the n8n editor because
`resource` is `noDataExpression: true`, so the automated tests are the only meaningful check.

**Implementation Note**: In `--auto` runs, attach the regression-check evidence to the PR instead of
waiting for a manual gate.

---

## Testing Strategy

### Unit Tests:

- Per node (Deck, Files, News): three-item run where items differ in `operation` and `resource`; the outputs prove
  per-item dispatch and correct `pairedItem`.
- The fake `getNodeParameter` is index-sensitive and throws on unknown `(name, index)` pairs.

### Integration Tests:

- None added. Live `test/n8n-cli/` flows cannot set an expression on a `noDataExpression` parameter.

### Manual Testing Steps:

1. (Automated in the success criteria) Introduce index `0` in Deck. Confirm that the lint and the
   test both fail, then revert.

## Performance Considerations

None. These are test and lint changes only.

## Migration Notes

None. No runtime behaviour changes.

## References

- Issue: #62
- Roadmap entry: `context/foundation/roadmap.md:292-297`
- Fix commit: `dee54d5`
- Dispatch code: `nodes/NextcloudDeck/NextcloudDeck.node.ts:86-154`,
  `nodes/NextcloudFiles/NextcloudFiles.node.ts:84-85`, `nodes/NextcloudNews/NextcloudNews.node.ts:85-86`
- Lint overlay: `eslint.safety.config.mjs`, CI `.github/workflows/ci.yml:30-34`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Guard per-item dispatch and close the investigation

#### Automated

- [x] 1.1 Safety lint passes on the current tree: `npm run lint:safety` — e275707
- [x] 1.2 Standard n8n lint passes: `npm run lint` — e275707
- [x] 1.3 All tests pass, including the three new multi-item execute tests: `npm test` — e275707
- [x] 1.4 Build passes: `npm run build` — e275707
- [x] 1.5 Guard catches a regression (index `0` in Deck fails lint:safety and the Deck multi-item test; reverted) — e275707
- [x] 1.6 CI runs the test suite (`npm test` step in `ci.yml`, green on the PR) — e275707
