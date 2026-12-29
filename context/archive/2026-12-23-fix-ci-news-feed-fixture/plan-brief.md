# Fix News feed pin-data factory — Plan Brief

> Full plan: `context/changes/fix-ci-news-feed-fixture/plan.md`

## What & Why

`createNewsFeed` in the pin-data factories lacks `nextUpdateTime`, added to `NewsFeed` by the News refactor. The resulting type error makes `npm test` fail and CI skip the build step. Fix it first so every other change has green checks.

## Starting Point

`satisfies Complete<NewsFeed>` at `test/fixtures/pin-data/factories.ts` requires all keys; `nextUpdateTime` is missing. All 445 tests pass.

## Desired End State

Factory supplies the field, fixtures regenerated if changed, `npm test`/lint/build and CI green.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Value | `nextTimestamp()` | Epoch-seconds like `added`; fits the field | Plan |
| Key position | Last in literal | Keeps seeded faker draw order, so other fixture values don't churn | Plan |
| Complexity | LOW | One-line change plus fixture regen; no questions needed | Plan |

## Scope

**In scope:** factory field, fixture regeneration, CI green.
**Out of scope:** interface/repository changes, loosening `Complete<T>`, other CI changes.

## Architecture / Approach

Single edit in `factories.ts`, then `npm run fixtures:pin`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Factory + verify | Green `npm test`, build, CI | Fixture regen churning unrelated values |

**Prerequisites:** none. **Estimated effort:** ~1 short session.

## Open Risks & Assumptions

- Other pre-existing CI failures (lint, build) may surface once the build step runs; they'd be fixed in this PR per policy.

## Success Criteria (Summary)

- `npm test` exits 0; CI green including build.
