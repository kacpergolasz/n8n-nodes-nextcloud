# Picker search filter Implementation Plan

## Overview

Seven searchable pickers ignore the text the user types, so the list never narrows. Add one
shared filtering helper and use it in all seven (#125).

## Current State Analysis

These `listSearch` methods take no `filter` argument and return every option:

| Method | File | Picker |
| --- | --- | --- |
| `getCalendars` | `nodes/NextcloudCalendar/listSearch/getCalendars.ts` | Calendar |
| `getBoards` | `nodes/NextcloudDeck/listSearch/getBoards.ts` | Deck board |
| `getStacks` | `nodes/NextcloudDeck/listSearch/getStacks.ts` | Deck stack |
| `getFolders` | `nodes/NextcloudNews/listSearch/getFolders.ts` | News folder |
| `getFeeds` | `nodes/NextcloudNews/listSearch/getFeeds.ts` | News feed |
| `getFolders` | `nodes/NextcloudNewsTrigger/listSearch/getFolders.ts` | News Trigger folder |
| `getFeeds` | `nodes/NextcloudNewsTrigger/listSearch/getFeeds.ts` | News Trigger feed |

Each one loads `{ name, value }` options and maps them straight into `results`.

### Key Discoveries:

- The Files and Files Trigger pickers already filter: a trimmed, case-insensitive substring
  match, where empty text matches everything (`nodes/NextcloudFiles/shared/filesPaths.ts:169`).
- `runListSearch` calls the method with no arguments (`nodes/shared/test/executeHarness.ts:410`),
  so tests cannot pass typed text yet.
- None of the seven paginates: each loads the full list in one request, so filtering the
  loaded list is complete.

## Desired End State

Typing in any of the seven pickers leaves only the options whose name contains the text,
ignoring case and surrounding spaces. Empty text shows everything, in the same order as today.
Verified by `npm test`.

## What We're NOT Doing

- Files and Files Trigger pickers: they already filter while walking the tree, and keep their code.
- Filtering on the server: the Calendar, Deck and News list requests stay as they are.
- Matching on ids, fuzzy matching, accent folding, re-sorting or pagination.
- Merging the near-identical News and News Trigger `listSearch` files.

## Implementation Approach

A pure function in `nodes/shared/` turns loaded options plus the typed text into an
`INodeListSearchResult`. Each of the seven methods accepts `filter?: string` and returns through
it. Loaders (`load*`) and error handling stay unchanged.

## Design Pattern

**Pattern**: none. One plain function, called from seven places.

**Why here**: the behaviour is the same everywhere and needs no variation or state.

**Already used in**: shared pure helpers such as `nodes/shared/parse.ts`.

## Phase 1: Filter every picker

### Overview

Add the helper, use it in the seven methods, and cover it with tests.

### Changes Required:

#### 1. Shared helper

**File**: `nodes/shared/listSearch.ts` (new)

**Intent**: One place that decides what "matches the typed text" means for name-based pickers.

**Contract**: `toListSearchResult(options: ReadonlyArray<{ name: string; value: string }>, filter?: string): INodeListSearchResult`.
Keeps options whose `name` contains `filter.trim()`, case-insensitively. Missing, empty or
whitespace-only `filter` keeps all. Order is preserved; `results` entries carry `name` and `value`.

#### 2. The seven `listSearch` methods

**File**: the seven files in the table above

**Intent**: Honour the typed text.

**Contract**: each takes `filter?: string` and returns `toListSearchResult(<loaded options>, filter)`.
`getStacks` still returns `{ results: [] }` when no board is selected. The `getFeeds` methods keep
narrowing by the selected folder first; the typed text applies to what remains.

#### 3. Test harness

**File**: `nodes/shared/test/executeHarness.ts`

**Intent**: Let tests pass the typed text, as n8n does.

**Contract**: `runListSearch` input gains optional `filter?: string`, passed as the first argument
to the method. Existing callers are unaffected.

#### 4. Tests

**Files**: `nodes/shared/test/listSearch.test.ts` (new), and the `listSearch` describe blocks in
`NextcloudCalendar`, `NextcloudDeck` and `NextcloudNews` `*.operations.test.ts`; News Trigger cases
go in `nodes/NextcloudNewsTrigger/test/NextcloudNewsTrigger.listSearch.test.ts` (new).

**Intent**: Prove the helper's rules and that every one of the seven methods passes the text on.

**Contract**: helper tests cover match (partial, different case, surrounding spaces), no match and
empty or missing filter. Each of the seven methods has a match, a no-match and an empty-filter case
run through `runListSearch`, using the existing reply fixtures. The `getFeeds` methods also have one
case combining a selected folder with typed text.

#### 5. Changelog

**File**: `CHANGELOG.md`

**Intent**: Record the user-visible fix.

**Contract**: one line under `[Unreleased]` → `Fixed`: the Calendar, Deck, News and News Trigger
pickers now narrow by the typed text.

### Success Criteria:

#### Automated Verification:

- Tests pass, including match, no match and empty filter for all seven methods: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build passes: `npm run build`

---

## Testing Strategy

### Unit Tests:

- Helper rules, and each picker method through `runListSearch`.

### Integration Tests:

- None added. n8n passing the typed text to a searchable `listSearch` method is framework
  behaviour that the Files pickers already rely on.

### Manual Testing Steps:

None required.

## References

- Feature issue: #125
- Existing matching rule: `nodes/NextcloudFiles/shared/filesPaths.ts:169`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Filter every picker

#### Automated

- [x] 1.1 Tests pass, including match, no match and empty filter for all seven methods: `npm test` — e5c1673
- [x] 1.2 Lint passes: `npm run lint` — e5c1673
- [x] 1.3 Safety lint passes: `npm run lint:safety` — e5c1673
- [x] 1.4 Build passes: `npm run build` — e5c1673
