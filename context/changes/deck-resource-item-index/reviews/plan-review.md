<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Per-item `resource` / `operation` dispatch guard

- **Plan**: context/changes/deck-resource-item-index/plan.md
- **Mode**: Deep
- **Date**: 2026-12-11
- **Verdict**: REVISE → SOUND after fixes
- **Findings**: 1 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | WARNING |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | FAIL |

## Grounding
Grounding: 6/6 paths ✓, symbols ✓ (`getNodeParameter('resource', i)` in Deck/Files/News, the `Unsupported resource` / `is not supported` branches in all three, `getCredentials` reads only `nextcloudApi`, `formatDeckAccessErrorMessage` passes non-403/404 messages through, vitest `include: nodes/**/test/**/*.test.ts`), brief↔plan ✓

## Findings

### F1 — Manual Verification bullet without a Progress row

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 — Success Criteria
- **Detail**: Phase 1 had a `- None. …` bullet under Manual Verification, but `## Progress` has no Manual subsection. This breaks the Progress↔Phase contract that `/10x-implement` parses.
- **Fix**: Turn the bullet into a prose sentence (no checklist item).
- **Decision**: FIXED — Manual Verification is now prose; Progress unchanged.

### F2 — Multi-item test does not prove per-item `operation`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: End-State Alignment
- **Location**: Phase 1 §2 — Multi-item execute tests
- **Detail**: Both items used `operation: 'bogus'`, so an `operation` read at index `0` would still pass. Only the lint rule would catch it, while the end state claims behavioural proof of per-item dispatch.
- **Fix**: Use 3 items: two with a valid resource and different unknown operations (`bogusA`, `bogusB`) and one with an unknown resource; assert each message.
- **Decision**: FIXED — plan §2, Testing Strategy and the brief updated.

### F3 — New `no-restricted-syntax` may override a base-config entry

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §1 — Safety lint rule
- **Detail**: In flat config, a rule set in a later block replaces earlier options for that rule. If `@n8n/node-cli`'s config already sets `no-restricted-syntax` for `nodes/**`, the new block would silently drop those restrictions in `lint:safety`. This could not be checked here (no Node toolchain or `node_modules` on the planning host).
- **Fix**: Check `--print-config` first and merge any existing entries.
- **Decision**: FIXED — added under Critical Implementation Details; brief key risk updated.

### F4 — Roadmap status format left open

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 §3 — Roadmap
- **Detail**: The plan said "follow the existing convention if it has one". `roadmap.md` does have one (`- **Status:** done`, e.g. line 83).
- **Fix**: Name the exact line: `- **Status:** done (2026-12-11, #62)`.
- **Decision**: FIXED.
