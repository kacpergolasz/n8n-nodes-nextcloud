<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Pin-mock fixtures from entity types

- **Plan**: context/changes/pin-mock-fixtures-from-entity-types/plan.md
- **Scope**: All phases (plan #88, phases #98/#107 and their reviews #99/#108, all merged into main; diff `ef268c3^..048a93a`, non-docs files)
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Verification run (Node 24.24, `npm ci`, on main + this review branch)

| Check | Result |
|-------|--------|
| `npm run fixtures:pin` then `git status` | 8 files written, tree clean (no drift) |
| `npm test` | 38 files / 384 tests pass, Type Errors: no errors |
| `npm run lint` | 0 errors, 5 warnings (existing, untouched files) |
| `npm run lint:safety` / `npm run build` | clean / successful |
| `prettier --check` on scripts, fixtures, configs, README, package.json | clean |

## Plan adherence

Factories (`PinEntities`, mapped `Factories`, per-entity `Complete<T>` check, per-factory seed), generator through native TS stripping with no new dependency, 8 committed fixtures, drift/shape/Deck-schema/type-equality tests, and docs all match the plan including the Q1 decision (typed factories, Zod kept). Only runtime-file change is `export` on `deckStackSchema` (visibility only, reviewed in phase 1). Fixtures and scripts are outside `files: ["dist"]`, so nothing ships. Open manual item 1.6 stays unchecked (needs a live editor).

## Findings

### F1 — Documented paste format never verified in the n8n editor

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: test/fixtures/pin-data/README.md:30-35
- **Detail**: The README says to paste the `[{ "json": … }]` array into the OUTPUT pin editor. The editor may expect plain item objects, in which case pasted items get a single `json` field. Manual item 1.6 was never run (it needs a human with an editor), and the phase 2 thread on this was resolved without an answer. I cannot run an n8n editor here.
- **Fix**: Run 1.6, then correct the README and, if needed, add an unwrapped output mode.
- **Decision**: DEFERRED — follow-up https://github.com/kacpergolasz/n8n-nodes-nextcloud/issues/113 (outside this change's automated scope; needs a live editor).

### F2 — Required Node version for `npm run fixtures:pin` not documented

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: test/fixtures/pin-data/README.md (Regenerate)
- **Detail**: The script relies on Node's built-in TypeScript stripping (unflagged from Node 22.18). The root README lists "Node v22 or higher", so a v22.0-22.17 user would get a confusing error.
- **Fix**: Add a one-line Node version note to the Regenerate section.
- **Decision**: FIXED — note added (Node 22.18+, CI and n8n use 24).
