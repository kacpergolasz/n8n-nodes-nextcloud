# Per-item `resource` / `operation` dispatch guard — Plan Brief

> Full plan: `context/changes/deck-resource-item-index/plan.md`

## What & Why

Issue #62 reports that `NextcloudDeck.execute` reads `resource` at item index `0`. In a multi-item run,
every item would then be dispatched on the first item's resource. The issue asks for an audit of
all suite nodes, including future ones. The audit shows the bug is already fixed. This change adds
a guard so the bug cannot come back, and closes the stale roadmap investigation.

## Starting Point

Deck has read `resource` at index `i` since `dee54d5` (2026-07-19). Files, News and Calendar also read
at `i`, and Calendar has no `resource` dispatch at all. Every `resource` / `operation` property is
`noDataExpression: true`, so the editor cannot drive them with expressions. No test runs `execute()`
with more than one item, and no lint rule bans a fixed-index read. The roadmap still lists the
investigation as open.

## Desired End State

CI fails on any `getNodeParameter('resource' | 'operation', 0)` in node code, which also covers
future nodes. Deck, Files and News each have a multi-item test proving per-item dispatch. The
roadmap entry is marked resolved, with the audit outcome.

**Complexity: LOW.** No runtime code changes. The work is one lint rule, three small test files and
one doc edit, all following existing patterns. The only unknown is the exact ESLint selector, which
could not be run locally (no Node on the planning host).

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Code fix | None; the defect is already fixed in `dee54d5` | `NextcloudDeck.node.ts:86` reads at `i`; changing it again would be churn | Research |
| Future-node guard | `no-restricted-syntax` rule in `eslint.safety.config.mjs` | Already enforced in CI for `nodes/**`; the only check that covers nodes not yet written | Research |
| Regression test | Multi-item `execute()` test per resource-dispatching node (Deck, Files, News) | Profile Q1/Q2: testable logic gets a test on the real code path | Profile Q1, Q2 |
| Test technique | Unsupported resource/operation errors with `continueOnFail`, no HTTP mock | Error messages expose which resource and operation each item used (3 items); smallest fake possible | Plan |
| `authentication` read at index `0` | Leave as is | Credentials are per node in n8n; `getCredentials` runs once before the loop | Research |
| Shared test helper / dispatcher refactor | No; three local fakes | Profile S3: no premature abstraction | Profile S3 |
| Roadmap entry | Mark resolved with the audit outcome | Profile P2: a stale doc is a bug | Profile P2 |
| CI test step | Add `npm test` to `ci.yml` | CI ran lint and build only, so tests gated nothing (found while fixing the lockfile) | Profile Q4 |

## Scope

**In scope:** lint guard; multi-item execute tests for Deck, Files and News; `npm test` step in CI (it was missing); roadmap update.

**Out of scope:** changes to any `execute()` body; Calendar multi-item test (no resource
dispatch); trigger nodes; typing Calendar's `operation` read (nice-to-have, S2).

## Architecture / Approach

The static guard (ESLint selector on `getNodeParameter` with literal `'resource'|'operation'` and
literal `0`) prevents reintroduction anywhere in `nodes/**`. Behavioural tests call each node's real
`execute()` with a fake `IExecuteFunctions` whose `getNodeParameter` depends on the item index. The
fake makes the two items take different error branches, so the outputs show which resource each
item was dispatched on.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Guard per-item dispatch and close the investigation | Lint rule + 3 multi-item tests + `npm test` in CI + resolved roadmap entry | Selector too broad/narrow, or overriding a base `no-restricted-syntax`; checked by `--print-config` and the deliberate-regression step |

**Prerequisites:** Node toolchain to run `npm ci`, `lint`, `lint:safety`, `test` and `build`.
**Estimated effort:** ~1 short session, 1 phase.

## Open Risks & Assumptions

- The ESLint selector has not been run yet (no Node on the planning host). Phase 1 checks it on the
  real tree and on a deliberate regression.
- `getCredentials` in Files/News may need extra context methods in the fake. These are added as
  needed and stay local to each test.
- The issue's reported scenario cannot happen in the editor (`noDataExpression`). The guard protects
  programmatic/tool callers and future nodes.

## Success Criteria (Summary)

- Reintroducing index `0` for `resource`/`operation` in any node fails CI, both lint and test.
- The roadmap no longer lists the investigation as open.
