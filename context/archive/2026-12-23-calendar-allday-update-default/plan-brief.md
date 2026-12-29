# Calendar Update Fields All Day Default — Plan Brief

> Full plan: `context/changes/calendar-allday-update-default/plan.md`

## What & Why

In Calendar **Update**, adding the Update Fields option **All Day** without changing it sends `allDay: false`. On an all-day event that asks for a switch to timed without Start and End, the guard throws, and the whole update fails, including an unrelated Summary change (#61). Adding All Day and leaving it alone should keep the event's current mode, the way an empty Timezone keeps the current TZID.

## Starting Point

All Day is a boolean option (`default: false`) in the Update Fields collection (`resources/event/index.ts:121-128`); `parseUpdateFields` passes it straight into the patch (`update.ts:45-47`). The patcher's guard (`ics/patchEvent.ts:232-238`) is correct and stays. Nothing tests the execute path from node parameters to the PUT body.

## Desired End State

All Day offers **Keep Current** (default) / **All Day** / **Timed**. Keep Current changes nothing; switching to Timed on an all-day event still needs Start and End. Saved workflows with the old boolean keep their old meaning. An execute-level test proves "All Day added unchanged + Summary" updates an all-day event.

## Key Decisions Made

**Complexity: LOW.** One option, one parser, one new test file, docs; the patcher and internal model stay as they are; one phase.

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Change id | New change `calendar-allday-update-default`, not `suite-partial-update` | The dispatched id is archived (PR #110) and its remote branch blocks `suite-partial-update/plan` (PR thread Q0, resolved). |
| Fix shape | Three-value option Keep Current / All Day / Timed (PR thread Q1, Kacper: 1) | Makes intent explicit instead of guessing it from which other fields are set. |
| Legacy saved booleans | Accepted with their old meaning | A8: existing workflows keep working. |
| Where the fix lives | UI option + `parseUpdateFields`; `EventUpdatePatch.allDay` stays boolean | A4: internal model stays neutral; the patcher is already correct. |
| Test level | Execute-level `eventUpdate` unit test with stubbed HTTP; no new live e2e | Q1/Q2: production path, scriptable; Update already has e2e and Create cannot make all-day events (PR thread Q2, resolved). |
| Convention | Add "mode switches get a Keep current default" to `update-convention.md` | P2: Tasks/Contacts Update ops should not repeat it. |

## Scope

**In scope:** All Day option shape, parser with legacy booleans, execute-level tests, CHANGELOG, update-convention rule, roadmap status. Added during the phase reviews (see the plan's Addendum): old string and number forms of All Day, a Calendar URL origin check, and Timezone validation.

**Out of scope:** patcher guard (Timezone validation was added later, see Addendum), All Day on Create, live e2e for all-day, other boolean Update Fields in the suite, timezone/VTIMEZONE work.

## Architecture / Approach

UI option (`keep` | `allDay` | `timed`, legacy `true` | `false`) → `parseUpdateFields` → `EventUpdatePatch.allDay` (`undefined` | `true` | `false`) → unchanged `patchEventCalendar`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. All Day as an explicit mode in Update Fields | Option, parser, execute-level tests, docs | n8n editor flags a saved boolean as an invalid option value |

**Prerequisites:** none (`main` @ 2ee1820).
**Estimated effort:** one session, one phase.

## Open Risks & Assumptions

- The n8n editor may mark a saved boolean `allDay` as an invalid option until the user re-picks it; the parser honours it (unit test), and that real n8n passes the stored boolean through unchanged is checked in manual step 1.7.

## Success Criteria (Summary)

- Adding All Day without changing it never breaks an update of an all-day event.
- Turning all-day off still needs Start and End, with the same clear error.
- Old workflows behave as before.
