# Picker search filter — Plan Brief

> Full plan: `context/changes/picker-search-filter/plan.md`

## What & Why

Calendar, Deck and News pickers say they are searchable, but typing does not narrow the list
(#125). We make all seven of them filter by the typed text through one shared helper.

## Starting Point

The seven `listSearch` methods ignore the `filter` argument n8n passes. The Files and Files
Trigger pickers already filter.

## Desired End State

Typing in any picker leaves only the names that contain the text, ignoring case and surrounding
spaces. Empty text shows the full list in today's order.

## Key Decisions Made

Complexity: **LOW**. One small function, seven call sites with the same shape, no new requests,
data or settings.

| Decision | Choice | Why |
| --- | --- | --- |
| Design pattern | none | One plain function covers all seven; nothing varies between them. |
| What matches | Name contains the text, case-insensitive, trimmed | Same rule the Files pickers already use. |
| Files pickers | Left as they are | They already filter, inside their own tree walk. |
| Where filtering happens | After loading, in the node | The lists are loaded whole in one request. |

## Scope

**In scope:** the shared helper, the seven methods, a `filter` input on the test harness, tests,
a CHANGELOG line.

**Out of scope:** Files pickers, server-side search, id or fuzzy matching, pagination, merging the
duplicated News Trigger files.

## Architecture / Approach

`load*` (unchanged) → `toListSearchResult(options, filter)` → n8n dropdown.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Filter every picker | Helper, seven pickers filtering, tests | Missing one of the seven; each gets its own tests |

**Prerequisites:** none.
**Estimated effort:** one session, one phase.

## Open Risks & Assumptions

- No end-to-end test is added: n8n passing the typed text to the method is framework behaviour the
  Files pickers already rely on.

## Success Criteria (Summary)

- Typing narrows every searchable picker.
- Match, no match and empty filter are tested for each.
