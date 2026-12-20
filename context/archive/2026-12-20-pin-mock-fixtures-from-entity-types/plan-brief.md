# Pin-mock fixtures from entity types — Plan Brief

> Full plan: `context/changes/pin-mock-fixtures-from-entity-types/plan.md`

## What & Why

A package command that produces n8n pin-data fixtures (`[{ "json": … }]`) for suite entities, so node UI can be tested with pinned output instead of live Nextcloud calls. n8n's pin flow takes concrete JSON only, so without generation, mocks drift from entity contracts.

## Starting Point

Entity types exist (News/Files interfaces, Deck Zod-inferred types); faker and zod are already devDependencies; no pin-data tooling exists.

## Desired End State

`npm run fixtures:pin` writes committed `test/fixtures/pin-data/<app>/<entity>.json`; `npm test` fails if they drift from the factories or (Deck) from the real schemas; README explains pasting.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Generation approach | Typed seeded-faker factories, Zod kept, no JSON Schema step (PR thread Q1, answered) | No new dependency (Q8); mapped type forces a factory per entity and a per-factory type-equality test fails loudly on drift | Plan |
| Fixture location | Committed under `test/fixtures/pin-data/` | Pasteable without running anything; drift test keeps them honest | Plan |
| Workflow `pinData` import | Out of scope, paste-only | Smallest slice (S1/S2) | Plan |
| Calendar | Excluded | No output entity type exists | Plan |

## Scope

**In scope:** Deck board/stack/card, News folder/feed/item, Files entry/share fixtures; generator; drift + schema tests; docs.

**Out of scope:** JSON Schema tooling, workflow-level pinData import, Calendar, runtime node changes.

## Architecture / Approach

Factories → generator wraps each in `{ json }` → JSON files → Vitest compares committed files to fresh output and parses Deck output with the repository Zod schemas.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Factories, generator, fixtures, tests | Whole mechanism for 8 entities | Running TS without a new dependency (Node 24 type stripping) |
| 2. Docs | README with paste flow | None |

**Prerequisites:** F-02 (done). **Estimated effort:** ~2 short sessions.

## Open Risks & Assumptions

- Type-equality tests rely on Vitest `expectTypeOf` being type-checked (typecheck mode or `tsc`); confirm in Phase 1.
- Assumes Node 24 type stripping works for the script; fallback in plan.

## Success Criteria (Summary)

- One command regenerates fixtures with no diff; tests guard drift.
- A fixture pastes into an OUTPUT pin in n8n.
