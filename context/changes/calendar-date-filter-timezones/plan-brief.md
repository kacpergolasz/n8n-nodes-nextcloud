# Calendar Get Many date filters — Plan Brief

> Full plan: `context/changes/calendar-date-filter-timezones/plan.md`

## What & Why

Get Many with After/Before silently misses events, so scheduled "today / next week" reports are wrong (#121,
P0). The server matches correctly; the node then filters again on the first `DTSTART` line in the document.

## Starting Point

TZID events, recurring series begun earlier and events already running are dropped. Limit cuts in server
order. Objects without `.ics` are never listed.

## Desired End State

Filtered Get Many returns everything overlapping the window, one item per occurrence, ordered by start, with
Limit applied last. With only After or only Before, a matching recurring event is an error.

**Complexity: MEDIUM.** One operation, but it involves CalDAV recurrence, time zones, a change in output shape
and, for suffix-less objects, the three other event operations.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Design pattern | `none` | One filter removed, one request and a sort added to one operation. | Plan |
| Matching | Overlap, decided by the server | The client filter is what loses events. | Issue #121 |
| Order and Limit | Sort by start (not before After), then Limit | Server order is not chronological, and old events must not fill the Limit. | Issue #121 / Plan |
| Expansion | Second request for recurring resources only (R1) | Ordinary events keep their current output. | Profile A8 |
| Only After or only Before | Error if a recurring event matches (Q1) | Bounds come from the workflow; the node assumes none. | Kacper |
| Update / Delete | Act on the whole series; documented (R2) | Per-occurrence edits are a separate change. | Profile S2 |
| Objects without `.ics` | Phase 3 of this change (Q2) | The issue names it, and it also loses events silently. | Kacper |

## Scope

**In scope:** overlap filtering, TZID ordering, occurrences, sort before Limit, suffix-less objects, tests and
field help.

**Out of scope:** editing single occurrences, client-side recurrence, pagination (#54), Update timezone
arithmetic (#60).

## Architecture / Approach

`calendar-query` (time-range) → split recurring resources → `calendar-multiget` with `expand` for those →
one item per `VEVENT` → sort → Limit.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Trust time-range | TZID and running events returned, sorted | Order changes for existing users |
| 2. Occurrences | One item per occurrence | Expanded times are UTC, unlike stored TZID form |
| 3. Suffix-less objects | Imported events listed and addressable | 404 fallback on Delete needs strict guards |

**Prerequisites:** E2E workflow (no Docker locally), label `e2e` on the phase PRs.
**Estimated effort:** three phase sessions.

## Open Risks & Assumptions

- Nextcloud 35 expands as the Sabre source reads; phase 2's live test checks it.
- A series past 3500 instances makes the server refuse the expand.
- Workflows that filter with one bound start failing once a recurring event matches (accepted, Q1).
- Delete downstream of an expanded list removes the series on the first item and gets 404 on the rest.

## Success Criteria (Summary)

- The two events the issue saw missing are returned.
- A recurring event appears on each date it occurs in the window.
- The live e2e test proves both against a real Nextcloud.
