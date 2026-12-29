# Calendar Update Fields All Day Default Implementation Plan

## Overview

Calendar **Update** treats the Update Fields option **All Day** as an explicit mode toggle the moment it is added, and its default is `false`. Adding it without touching it on an all-day event asks the patcher to turn the event into a timed one, the intentional guard throws ("Cannot turn off All Day without Start and End"), and the whole update fails, including unrelated fields such as Summary. This plan makes "add All Day, leave it as it is" mean "keep the current mode", the way an empty Timezone already means "keep the current TZID".

Feature issue: #61 (roadmap Investigations → "Calendar Update Fields `allDay` boolean default footgun").

## Current State Analysis

- `nodes/NextcloudCalendar/resources/event/index.ts:121-128` — Update Fields option `allDay`, `type: 'boolean'`, `default: false`. n8n puts the default into the collection as soon as the option is added, so "added but unchanged" and "explicitly off" are the same value.
- `nodes/NextcloudCalendar/resources/event/update.ts:45-47` — `parseUpdateFields` copies any present `allDay` into `EventUpdatePatch.allDay` via `parseRequiredBoolean`. Timezone (`update.ts:48-53`) already has the omit pattern: empty → key not set.
- `nodes/NextcloudCalendar/ics/patchEvent.ts:232-238` — guard: current DTSTART is DATE and `nextAllDay === false` without both Start and End → throw. The guard is correct (reusing `YYYYMMDD` as DATE-TIME is invalid RFC 5545) and stays.
- `nodes/NextcloudCalendar/EventInterface.ts:36` — `EventUpdatePatch.allDay?: boolean`: the neutral internal model (A4). It does not need to change; the fix belongs at the UI / parse boundary.
- Tests: `nodes/NextcloudCalendar/test/ics.patch.test.ts:333-348` covers the guard; no test covers the execute path (`eventUpdate`) at all, so nothing tests the UI default that triggers the guard (Kacper's comment on #61).
- Live e2e (`test/e2e/calendar-oauth2.e2e.test.ts`) covers Update with Summary only; Create cannot make all-day events, so an all-day e2e fixture needs a raw CalDAV seed.

## Desired End State

- Adding **All Day** to Update Fields and leaving it at its default changes nothing about the event's date mode. Combined with Summary on an all-day event, the update succeeds, Summary changes, DTSTART/DTEND stay `VALUE=DATE`.
- Turning all-day **on** or **off** is an explicit choice in the UI. Turning it off on an all-day event still needs Start and End (existing guard and error text).
- Saved workflows that stored the old boolean keep their old meaning (A8).
- A unit test drives `eventUpdate` from node parameters to the PUT body and proves the regression is gone.

Verify: `npm test`, `npm run lint`, `npm run lint:safety`, `npm run build` green; the new execute-level test fails on `main` and passes after the change.

### Key Discoveries:

- The bug is at the UI/parse boundary, not in the patcher: `patchEventCalendar` behaves correctly for an explicit `allDay: false` (`patchEvent.ts:232-238`).
- Timezone already follows "default = keep current" (`update.ts:48-53`, description at `index.ts:166-167`); this plan applies the same contract to All Day.
- `context/foundation/update-convention.md` describes Update Fields semantics but says nothing about boolean defaults inside a collection; the lesson belongs there (P2).

## What We're NOT Doing

- No change to the patcher's guard or to `EventUpdatePatch` (internal model stays `boolean | undefined`).
- No heuristic that guesses intent from which other fields are present (e.g. "flip only when Start and End are both set") — rejected in PR thread Q1 (it still guesses: an all-day event moved with Start + End would silently become timed).
- No All Day on **Create** (Create stays timed-only).
- No live e2e for the all-day path: Create cannot make an all-day event, so the e2e would need a raw CalDAV seed helper; the Update path already has e2e coverage and the bug is in pure parse logic covered by the execute-level unit test (Q2, Q3 rules, see PR thread Q2).
- No audit of other boolean Update Fields across the suite (Files share `publicUpload` is a sparse setter where `false` is a valid explicit value, not a mode switch guarded by a throw).
- No timezone/VTIMEZONE work (separate roadmap investigations).

## Implementation Approach

Replace the boolean **All Day** option with a three-value option (decided — PR thread Q1, answer 1):

| Value | Label | Meaning | Patch |
|---|---|---|---|
| `keep` (default) | Keep Current | no mode change | `allDay` not set |
| `allDay` | All Day | store dates only | `allDay: true` |
| `timed` | Timed | store date-times (needs Start and End when the event is all-day now) | `allDay: false` |

The parameter keeps `name: 'allDay'` and `displayName: 'All Day'`, so saved workflows keep their key. `parseUpdateFields` accepts the new string values and the legacy booleans (`true` → `allDay: true`, `false` → `allDay: false`, i.e. old meaning unchanged). `keep` alone counts as "no field selected", like an empty Timezone.

## Critical Implementation Details

**Legacy boolean values.** A saved workflow can hold `updateFields.allDay = true | false`. The parser must accept both types; any other value (unknown string, number) is a clear `NodeOperationError` naming All Day and the allowed values. The execute-level test proves the parser maps a boolean to the old meaning, but its stubbed `getNodeParameter` bypasses n8n's own parameter handling; whether real n8n hands a stored boolean to an `options` parameter unchanged is checked only by manual step 1.7 (local n8n run).

## Phase 1: All Day as an explicit mode in Update Fields

### Overview

Change the UI option, the parser and the docs; add the execute-level regression test Kacper asked for.

### Changes Required:

#### 1. Update Fields option

**File**: `nodes/NextcloudCalendar/resources/event/index.ts`

**Intent**: Make "added but unchanged" mean "keep the current mode", and make on/off an explicit choice.

**Contract**: Update Fields option `allDay` becomes `type: 'options'`, `default: 'keep'`, options `Keep Current` (`keep`), `All Day` (`allDay`), `Timed` (`timed`). Description says that Timed on an all-day event needs Start and End. Option order inside the collection stays alphabetical by displayName (n8n lint).

#### 2. Parser

**File**: `nodes/NextcloudCalendar/resources/event/update.ts`

**Intent**: Map the option to `EventUpdatePatch.allDay` without changing the internal model.

**Contract**: `parseUpdateFields` maps `'keep'` → key omitted, `'allDay'` | `true` → `true`, `'timed'` | `false` → `false`; anything else throws `Error` naming All Day and the allowed values (wrapped into `NodeOperationError` by the existing catch). Export `parseUpdateFields` (or keep it private and test through `eventUpdate` only — implementer's call; the execute-level test below is required either way). "Select at least one field" error text stays.

#### 3. Execute-level tests

**File**: `nodes/NextcloudCalendar/test/eventUpdate.test.ts` (new)

**Intent**: Test the production path from node parameters to the PUT body (Q1), with a stubbed `IExecuteFunctions` whose HTTP helper returns a fixed all-day ICS on GET and records the PUT, following the stub style in `test/getAll.test.ts`.

**Contract**: Cases:
- all-day event + `{ allDay: 'keep', summary: 'New' }` → PUT body has the new SUMMARY and `DTSTART;VALUE=DATE` / `DTEND;VALUE=DATE` unchanged (the regression from #61);
- `{ allDay: 'keep' }` alone → "Select at least one field" error, no HTTP call;
- `{ allDay: 'timed', summary: 'x' }` on an all-day event → existing "Cannot turn off All Day" error (guard still reachable);
- legacy `{ allDay: false, summary: 'x' }` on an all-day event → same error as today (old meaning kept); legacy `{ allDay: true }` on a timed event → DATE values;
- `{ allDay: 'allDay' }` on a timed event → DATE values;
- invalid value (e.g. `'yes'`) → error naming All Day.

#### 4. Docs

**Files**: `CHANGELOG.md`, `context/foundation/update-convention.md`, `context/foundation/roadmap.md`

**Intent**: Keep the docs current (P2) and record the rule so Tasks/Contacts Update ops do not repeat it.

**Contract**:
- CHANGELOG `[Unreleased]` → `### Fixed`: adding All Day to Calendar Update Fields without changing it no longer fails the update on all-day events; `### Changed`: All Day is now Keep Current / All Day / Timed (saved boolean values keep their meaning).
- update-convention "Sparse PUT + Update Fields": a collection option whose value switches a mode, and whose default would trigger a change or a guard, gets a "Keep current" default, never a bare boolean `false`.
- roadmap entry "Calendar Update Fields `allDay` boolean default footgun": Status → `addressed by #61 (calendar-allday-update-default)`.

### Success Criteria:

#### Automated Verification:

- New `eventUpdate.test.ts` "keep + summary on an all-day event" case fails on `main` and passes after the change
- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Safety lint passes: `npm run lint:safety`
- Build passes: `npm run build`
- CI green on the phase PR: `gh pr checks <pr> --watch`

#### Manual Verification:

- In the n8n editor, Update → Add Field → All Day shows Keep Current / All Day / Timed with Keep Current selected; a workflow saved with the old boolean runs with its old meaning; the editor may mark the stored boolean as an invalid option until it is re-picked — acceptable, report what you saw in the PR (needs a real n8n, the unit test stubs `getNodeParameter`)

**Implementation Note**: In `--auto` runs, try the manual check through the local n8n under `test/n8n-cli/calendar/` (import a workflow with `updateFields.allDay: false`, run, inspect); list it for Kacper only if that cannot run.

---

## Testing Strategy

### Unit Tests:

- Execute-level `eventUpdate` tests listed in Phase 1 §3 (production path, stubbed HTTP).
- Existing `ics.patch.test.ts` guard tests stay unchanged and green.

### Integration Tests:

- Existing Calendar e2e (Summary Update) keeps passing; no new e2e (see What We're NOT Doing).

### Manual Testing Steps:

1. Create an all-day event in Nextcloud Calendar.
2. n8n Calendar → Update → Event ID; Update Fields: Summary = "x", All Day = Keep Current → succeeds, event still all-day.
3. Same with All Day = Timed and no Start/End → clear error; with Start and End → event becomes timed.

## Performance Considerations

None.

## Migration Notes

Saved workflows with `updateFields.allDay` as a boolean keep working with the old meaning. Pre-1.0 param-shape change is called out in CHANGELOG (update-convention "Pre-1.0 param-shape note").

## Addendum: scope added during Phase 1 reviews

Recorded by the feature review so the plan matches the code (P2). Each item was decided in a phase review and is listed in the CHANGELOG.

- **Old string and number forms of All Day** (`"true"`/`"false"`, `"1"`/`"0"`, `1`/`0`) keep their old meaning, as `parseRequiredBoolean` accepted them (technical review F1, A8; 57166e2). This goes beyond the parser contract above, which lists only `true`/`false`.
- **Tests read the UI default** from `eventDescription` and run it through `eventUpdate` (technical review F2; 57166e2). There is also a positive Timed case with Start and End (plan review of the phase, F1; 51d092b).
- **Calendar URL origin check** in `GenericFunctions.ts` (`resolveCalendarPath`, `resolveCalendarUrl`): a full URL in **Calendar** must have the same protocol, host and port as the credential's Base URL. Test: `test/calendarOrigin.test.ts` (technical review F3, Kacper's choice in the PR thread; 9583464). This is outside the All Day slice and affects all five Calendar operations.
- **Timezone validation** in `ics/patchEvent.ts` (`assertSafeTzid`): Timezone values with control characters, quotes, colons, semicolons or commas are rejected (technical review F3; 9583464). This overrides two lines of What We're NOT Doing: the patcher changed, though the guard and `EventUpdatePatch` did not, and there is one timezone change.
- **Deferred:** a multi-day timed event switched to All Day loses its last day (technical review F4) → #158.

## References

- Issue: #61; roadmap entry "Calendar Update Fields `allDay` boolean default footgun"
- Archived parent change: `context/archive/2026-07-22-suite-partial-update/`
- Guard: `nodes/NextcloudCalendar/ics/patchEvent.ts:232-238`; guard test `nodes/NextcloudCalendar/test/ics.patch.test.ts:333-348`
- Omit pattern: `nodes/NextcloudCalendar/resources/event/update.ts:48-53`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: All Day as an explicit mode in Update Fields

#### Automated

- [x] 1.1 New eventUpdate.test.ts regression case fails on main and passes after the change — 0a17153
- [x] 1.2 Unit tests pass: npm test — 0a17153
- [x] 1.3 Lint passes: npm run lint — 0a17153
- [x] 1.4 Safety lint passes: npm run lint:safety — 0a17153
- [x] 1.5 Build passes: npm run build — 0a17153
- [x] 1.6 CI green on the phase PR — 0a17153

#### Manual

- [ ] 1.7 Editor shows Keep Current / All Day / Timed and a saved boolean workflow still runs
