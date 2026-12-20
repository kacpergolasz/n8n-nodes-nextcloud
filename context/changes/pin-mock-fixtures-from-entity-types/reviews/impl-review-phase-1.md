<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Pin-mock fixtures from entity types — Phase 1

- **Plan**: context/changes/pin-mock-fixtures-from-entity-types/plan.md
- **Scope**: Phase 1 of 2 (`git diff pin-mock-fixtures-from-entity-types/plan...pin-mock-fixtures-from-entity-types/p1`)
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Verification run (independent, Node 24.24, on the review branch)

| Check | Result |
|-------|--------|
| `npm run fixtures:pin` then `git status` | 8 files written, working tree clean (no drift) |
| `npm test` | 35 files / 346 tests pass, `Type Errors: no errors` |
| `npm run lint` | 0 errors, 5 warnings (`non-required-fields-in-collection`, in untouched node files, pre-existing) |
| `npm run lint:safety` | clean |
| `npm run build` | successful |
| `prettier --check` on scripts, fixtures, tsconfig.typecheck.json, vitest.config.mjs | clean |
| Drift probe: added optional `driftProbe?: string` to `NewsFolder` (reverted afterwards) | vitest typecheck fails: `'{ id; name }' does not satisfy 'Complete<NewsFolder>'`, so an added optional field breaks the run as the plan intends |

## Plan adherence

- `factories.ts`: `PinEntities`, `Factories` mapped type, 8 factories with `(overrides?: Partial<T>) => T`, `import type` for entities, per-entity `faker.seed`. MATCH.
- `scripts/generate-pin-data.ts` runs through Node's native TS stripping with `.ts` imports and no new dependency; sets `process.exitCode = 1` on failure. MATCH.
- Fixtures: 8 files under `deck/`, `news/`, `files/`, each `[{ "json": … }]`. MATCH.
- `pinData.test.ts`: drift (a), shape (b), Deck schemas (c) and type equality (d) are all present. Test (c) parses the real `deckCardSchema`, `deckBoardSchema` and `deckStackSchema`; none is re-implemented (profile Q1). MATCH.
- Manual 1.6 stays `[ ]`; it needs a live n8n editor and is correctly not ticked.

## Findings

### F1 — Node runtime file touched despite "no changes to node runtime code"

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: nodes/NextcloudDeck/repositories/DeckStack.repository.ts:15
- **Detail**: `deckStackSchema` changed from `const` to `export const`, plus a missing trailing newline added. The export is the minimum needed for test (c). It adds no runtime behaviour and `dist` output is unaffected.
- **Fix**: None. The plan's "no node runtime changes" is about behaviour; this is a visibility change the plan's test (c) requires.
- **Decision**: SKIPPED — benign and required by plan item 4(c).

### F2 — Fixture relations are not cross-consistent

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: test/fixtures/pin-data/factories.ts:183
- **Detail**: Each factory seeds independently, so ids that should agree (for example `deckStack.boardId` and the card's label `boardId`) differ between fixtures. Every fixture is valid on its own, which is what the plan requires. This only matters if someone pastes related fixtures into one workflow and expects the ids to line up.
- **Fix**: None now. Revisit only if a node test needs related fixtures.
- **Decision**: SKIPPED — not required by the plan; each file is a standalone paste target (profile S2/S3).
