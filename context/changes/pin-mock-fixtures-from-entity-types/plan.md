# Pin-mock fixtures from entity types Implementation Plan

## Overview

Give developers one package command that writes n8n pin-data fixtures (`[{ "json": { … } }]`) for the suite entities (Deck board/stack/card, News folder/feed/item, Files directory entry/share), so they can paste them into the editor's OUTPUT pin/mock flow and test node UI without a live Nextcloud. Fixtures are built by typed factories, so a change to an entity type that is not mirrored in the factory fails `tsc`/tests instead of silently drifting.

## Current State Analysis

- Entity contracts are split: plain TS types in `nodes/NextcloudNews/NewsInterface.ts` (`NewsItem`, `NewsFeed`, `NewsFolder`) and `nodes/NextcloudFiles/FilesInterface.ts` (`DirectoryEntry`, `ParsedShare`); Deck entities are `z.infer` types of strict Zod schemas in `nodes/NextcloudDeck/repositories/Deck{Card,Board,Stack}.repository.ts` (`deckCardSchema` is exported). Calendar has only input types (`EventInterface.ts`), no output entity.
- `@faker-js/faker` and `zod` are already devDependencies; faker is used only by `test/n8n-cli/calendar/generate-rich-event.mjs`.
- No pin-data tooling exists; `test/n8n-cli/` holds live (non-Vitest) workflows.
- Vitest includes only `nodes/**/test/**/*.test.ts` (`vitest.config.mjs`); `tsconfig.json` excludes tests, includes `nodes/**`, `credentials/**`.

## Desired End State

`npm run fixtures:pin` regenerates `test/fixtures/pin-data/<app>/<entity>.json`, each file an array of 1+ `{ "json": <entity> }` items ready to paste. Committed files are verified by `npm test` to equal the factory output (no drift), and Deck fixtures parse with the real repository schemas. README documents the paste flow.

### Key Discoveries:

- Deck repository schemas are `.strict()`, so a Deck fixture that parses with them proves it matches the live contract (`DeckCard.repository.ts:27-70`).
- n8n pin/mock consumes only concrete item JSON, never TS types or JSON Schema (roadmap F-03 risk), so a generate step is unavoidable.
- `faker` supports `faker.seed()` → deterministic output, needed for committed fixtures and a stable drift check.

## What We're NOT Doing

- No JSON Schema intermediate / `ts-json-schema-generator` (decided, PR thread Q1: typed factories, keep Zod).
- No workflow-level `pinData` import / n8n API call; paste-only (S2 follow-up if wanted).
- No Calendar fixtures (no output entity type exists); follow-up.
- No on-demand stdout mode beyond the generator writing files.
- No changes to node runtime code or `dist`; fixtures are dev-only and not published (`files: ["dist"]`).

## Implementation Approach

Typed factory per entity in `test/fixtures/pin-data/factories.ts`: `(overrides?) => Entity`, fields filled by seeded faker. A mapped type over an entity map (`{ [K in keyof PinEntities]: Factory<PinEntities[K]> }`) forces one factory per entity key; adding an entity to the map without a factory fails the build. Each factory also gets a type-level test (Vitest `expectTypeOf`) asserting the factory's return type equals the implemented entity type, so any difference (extra, missing or changed field) fails loudly, optional fields included. Deck keeps its Zod schemas as the source of truth (`z.infer` types). A small generator wraps each factory result in `{ json }` and writes JSON. A Vitest test re-runs the factories and compares to committed files, and parses Deck output with the repository Zod schemas (Q1/Q6: production schemas, not re-implemented).

## Critical Implementation Details

- **Runner**: the generator must run without a new dependency. Prefer Node 24 native TypeScript stripping (`node scripts/generate-pin-data.ts`), which requires fixture files to import each other with explicit `.ts` extensions and use `import type` for entity types. If importing the Deck repository schemas for the generator is impossible this way, keep schema parsing in the Vitest test only.
- **Determinism**: call `faker.seed(<constant>)` once per entity inside the factory run, so adding an entity does not reshuffle others' committed output.

## Phase 1: Factories, generator, committed fixtures, drift test

### Overview

Deliver the mechanism end to end for Deck, News and Files entities.

### Changes Required:

#### 1. Typed factories

**File**: `test/fixtures/pin-data/factories.ts`

**Intent**: One seeded-faker factory per entity, typed with the real entity type.

**Contract**: `PinEntities` (entity-name → entity type map) and `Factories = { [K in keyof PinEntities]: (overrides?: Partial<PinEntities[K]>) => PinEntities[K] }`; one factory per key: `deckCard`, `deckBoard`, `deckStack`, `newsItem`, `newsFeed`, `newsFolder`, `directoryEntry`, `parsedShare`: each `(overrides?: Partial<T>) => T`. Entity types imported with `import type` from the `*Interface.ts` / repository files.

#### 2. Generator and npm script

**File**: `scripts/generate-pin-data.ts`, `package.json`

**Intent**: Write each entity as a pin-data array to `test/fixtures/pin-data/<app>/<entity>.json` (tab-indented, trailing newline, matching prettier).

**Contract**: `npm run fixtures:pin` regenerates; output items are `{ "json": <entity> }`. Exit non-zero on write failure.

#### 3. Committed fixtures

**File**: `test/fixtures/pin-data/{deck,news,files}/*.json`

**Intent**: Generated output, committed so developers can paste without running anything.

#### 4. Vitest coverage for the fixtures

**File**: `test/fixtures/pin-data/pinData.test.ts`, `vitest.config.mjs`

**Intent**: Include `test/fixtures/**/*.test.ts`; assert (a) committed JSON equals generator output, (b) every item has shape `{ json: object }`, (c) Deck card/board/stack fixtures parse with the real repository schemas, (d) per factory, `expectTypeOf(factory result).toEqualTypeOf<Entity>()` so type drift fails loudly (needs Vitest typecheck enabled for the file or an `expectTypeOf` run that `tsc` also covers).

### Success Criteria:

#### Automated Verification:

- Generator runs: `npm run fixtures:pin` leaves `git diff` empty after the first commit
- Unit tests pass: `npm test`
- Lint passes: `npm run lint` and `npm run lint:safety`
- Build passes: `npm run build`
- Prettier check passes on the new files

#### Manual Verification:

- Paste one generated array (e.g. `deck/card.json`) into a node's OUTPUT pin in the n8n editor and confirm it is accepted and renders in table/JSON view

---

## Phase 2: Docs and drift guard in the workflow

### Overview

Make the command discoverable and document the paste flow and regeneration rules.

### Changes Required:

#### 1. Documentation

**File**: `test/fixtures/pin-data/README.md`, `README.md` (link only)

**Intent**: Explain what the fixtures are, `npm run fixtures:pin`, how to paste into OUTPUT pin, how to add an entity (add a factory, run the command, commit), and the accepted limits (paste-only, no Calendar).

### Success Criteria:

#### Automated Verification:

- Prettier check passes on the docs
- `npm test` and `npm run lint` still pass

#### Manual Verification:

- Following the README from a clean checkout produces the committed files with an empty `git diff`

---

## Testing Strategy

### Unit Tests:

- Committed fixtures equal factory output (drift), shape check, Deck schema parse, per-factory type equality with the implemented entity type.

### Integration Tests:

- None; live n8n paste is manual (an n8n editor pin cannot be driven from the existing test tooling).

## Performance Considerations

None; dev-only, runs in milliseconds.

## Migration Notes

None. Fixtures are not published.

## References

- Roadmap F-03: `context/foundation/roadmap.md`
- Issue: #56
- Entity types: `nodes/NextcloudNews/NewsInterface.ts`, `nodes/NextcloudFiles/FilesInterface.ts`, `nodes/NextcloudDeck/repositories/`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Factories, generator, committed fixtures, drift test

#### Automated

- [x] 1.1 `npm run fixtures:pin` leaves git diff empty after the first commit — 5ae1c06
- [x] 1.2 `npm test` passes (drift, shape, Deck schema and per-factory type-equality tests) — 5ae1c06
- [x] 1.3 `npm run lint` and `npm run lint:safety` pass — 5ae1c06
- [x] 1.4 `npm run build` passes — 5ae1c06
- [x] 1.5 Prettier check passes on new files — 5ae1c06

#### Manual

- [ ] 1.6 A generated array pastes into an OUTPUT pin in the n8n editor and renders

### Phase 2: Docs and drift guard in the workflow

#### Automated

- [x] 2.1 Prettier check passes on the docs — 9ac7355
- [x] 2.2 `npm test` and `npm run lint` still pass — 9ac7355

#### Manual

- [x] 2.3 README steps from a clean checkout reproduce the committed files with an empty git diff — 9ac7355
