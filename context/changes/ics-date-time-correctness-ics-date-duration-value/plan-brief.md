# ICS date/duration value class — Plan Brief

> Full plan: `context/changes/ics-date-time-correctness-ics-date-duration-value/plan.md`

## What & Why

ICS DATE / DATE-TIME / DURATION rules (exclusive all-day DTEND, all-day vs timed, TZID floating,
DURATION vs DTEND) are spread over `ics/dates.ts`, private helpers in `ics/patchEvent.ts` and
`GenericFunctions.ts`, with four separate regex parsers. The same-day all-day bug fixed ad hoc
with `addOneIcsDate` shows how easy an edge case is to miss. One value type makes the rules
testable in one place and gives #60 and #121 a base to fix on (#58 order: value class first).

## Starting Point

Free functions convert n8n ISO input ↔ ICS strings; Update re-parses existing values back to ISO
before re-encoding them; change detection and End-after-Start compare raw strings. Create uses
UTC/floating only; Update handles all-day and TZID; Get Many parses DTSTART with its own regex.

## Desired End State

`IcsDateValue` (and in Phase 3 `IcsDuration`) in `nodes/NextcloudCalendar/ics/values/` is the
only code that parses, formats, compares or shifts ICS dates; `resolveEventRange` holds the
exclusive-end rule for both Create and Update. Output, stored ICS and error messages are unchanged.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Shape | Immutable class with static constructors (`fromProperty`, `fromInput`, `fromInstant`) | The issue asks for a class; matches client classes and keeps `ics/` functions thin. |
| Location | `nodes/NextcloudCalendar/ics/values/`, not `nodes/shared/` | No second consumer yet (S3); `ics/` is the fixed RFC 5545 layer per `refactor-current-apis`. |
| Behaviour | Byte-identical Get output, ICS and error messages, incl. today's utc/floating digit comparison | Public behaviour stays (A8); characterization snapshots + existing suites are the regression net. |
| Sibling bugs | #60, #61, #121 stay out; TZID → instant added by them | Out-of-slice work is a named follow-up (S2); #58 orders them after this. |
| PR #67 overlap | Whichever merges second ports `floatingIcsToUtc` into the class | Keeps #67's DST fix without blocking either PR. |
| DURATION-only events | Phase 3 adds `IcsDuration` and allows Start / All Day / Timezone patches (Kacper, PR thread Q1: option 1) | The issue names duration values; a parser nobody uses would be dead code. |

## Scope

**In scope:** `IcsDateValue`, `resolveEventRange`, migration of `patchEvent.ts`, `build.ts`,
`ics/index.ts` projection, `parseDtStartFromIcs` / `toCalDavUtcStamp`; removal of replaced
helpers; Phase 3 `IcsDuration` + DURATION-only Update.

**Out of scope:** #60 timezone-only shift, #61 allDay default, #121 Get Many filter semantics,
`nodes/shared/` extraction, RRULE / VTIMEZONE handling, `date_end` for DURATION events in Get.

## Architecture / Approach

`IcsProperty` → `IcsDateValue.fromProperty` → (`withMode`, `addDays`, `equals`, `isAfter`) →
`resolveEventRange` → `toProperty`. n8n input enters through `IcsDateValue.fromInput`; Get output
leaves through `toGetOutput()`. Unchanged properties are never re-serialized.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. IcsDateValue and event range | Value type + range rule with unit tests; inline snapshots locking today's Create / Update / Get output; no callers changed | Missing a quirk of today's conversions |
| 2. Migrate Calendar callers | Create / Update / Get / Get Many on the value type; old helpers deleted | Subtle output or SEQUENCE drift; rebase with PR #67 |
| 3. IcsDuration | DURATION-only events accept Start / All Day / Timezone | New Update behaviour for DURATION-only events |

**Prerequisites:** S-09 Calendar Update path (done). **Estimated effort:** ~3 sessions.

## Open Risks & Assumptions

- PR #67 and `refactor-current-apis` Phase 3 touch the same files; rebase conflicts expected.
- Live Nextcloud checks need an instance; CI covers unit + e2e only.
- Wall-clock duration arithmetic across DST in TZID events is an accepted limit (S5), documented.

## Success Criteria (Summary)

- One module owns ICS date rules; no date regex elsewhere in the Calendar node.
- All existing Calendar tests pass with import changes only.
- (Phase 3) Moving a DURATION-only event no longer fails.
