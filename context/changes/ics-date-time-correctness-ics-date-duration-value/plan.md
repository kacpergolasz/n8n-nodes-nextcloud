# ICS date/duration value class — Implementation Plan

## Overview

Replace the scattered RFC 5545 DATE / DATE-TIME string helpers in the Calendar node with one
immutable value type, `IcsDateValue`, plus an event-range helper that enforces the exclusive
end rule in one place. `patchEvent.ts`, `build.ts`, the Get projection in `ics/index.ts`, and the
DTSTART parser in `GenericFunctions.ts` move onto it. A last phase adds `IcsDuration` so
DURATION-only events can take Start / All Day / Timezone updates (provisional — PR thread Q1).

Feature issue: #59 (parent #58, "ICS date/time correctness"). #58 orders the work: the value class
first, then the two bugs (#60 timezone-only shift, #121 Get Many filter time) on top of it.

## Current State Analysis

Date rules live in three places, each with its own regexes and string conventions:

- `nodes/NextcloudCalendar/ics/dates.ts` — `icsDateOrDateTimeToIso` (ICS → Get output, ~line 29),
  `isoToIcsDateTime` / `isoToIcsDate` / `isoToFloatingIcsDateTime` /
  `isoToFloatingIcsDateTimeInTzid` (n8n input → ICS), `tzidFromParams`, `utcNowIcsDateTime`,
  `icsDateTimeCompareKey` + `assertIcsEndAfterStart` (string comparison with `Z` stripped).
- `nodes/NextcloudCalendar/ics/patchEvent.ts` — private copies of the same rules:
  `isAllDayProp` (~60), `normalizeDateProp` (~76, change detection), `existingValueAsIsoish` (~83,
  a third ICS→ISO parser), `buildDtProp` (~97, mode switch all-day / TZID / UTC-or-floating),
  `addOneIcsDate` (~123, the ad-hoc exclusive-end bump from the Bugbot review), and the DURATION
  guard (~232) that rejects every date patch on DURATION-only events.
- `nodes/NextcloudCalendar/GenericFunctions.ts` — `toCalDavUtcStamp` (~126, same formatting as
  `utcNowIcsDateTime`) and `parseDtStartFromIcs` (~355, a fourth DATE / DATE-TIME regex parser,
  used by Get Many filtering in `resources/event/getAll.ts:90`).

`build.ts` (Create) uses `isoToIcsDateTime` + `assertIcsEndAfterStart` only (no all-day or TZID on
Create). Tests: `test/ics.dates.test.ts`, `test/ics.patch.test.ts` (20 cases incl. same-day
all-day bump, TZID preserve/overlay, DURATION reject/replace), `test/ics.roundtrip.test.ts`,
`test/GenericFunctions.test.ts:300-326` (DTSTART parsing, including the TZID-as-UTC behaviour #121
will correct).

Constraints:

- `refactor-current-apis` (in progress) fixes `nodes/NextcloudCalendar/ics/` as the RFC 5545
  domain layer; its Phase 3 moves CalDAV HTTP/XML into a client + repositories and may move
  `parseDtStartFromIcs` callers. ICS semantics must not leak into a client.
- Open PR #67 (fixes #60) adds `floatingIcsToUtc` to `dates.ts` and a `nextTzid` parameter to
  `existingValueAsIsoish`. Both files are rewritten here.

## Desired End State

- `nodes/NextcloudCalendar/ics/values/IcsDateValue.ts` is the only code that parses, formats,
  compares or shifts ICS DATE / DATE-TIME values. No other file under `nodes/NextcloudCalendar/`
  contains a `\d{8}T\d{6}` or `^\d{8}$` regex.
- The exclusive-end rule (same-day all-day bump + End after Start) exists once, in
  `ics/values/eventRange.ts`, and both Create and Update call it.
- Get / Get Many output, ICS written by Create and Update, and every error message are
  byte-identical to today for the same inputs (existing tests pass unchanged, except imports).
- (Phase 3, provisional) A DURATION-only event can change Start, All Day or Timezone without End;
  `IcsDuration` parses and applies RFC 5545 `dur-value`.

Verify: `npm run lint`, `npm run lint:safety`, `npm run test`, `npm run build` in CI; the grep in
Phase 2 returns nothing.

### Key Discoveries:

- Get output for all-day is `YYYY-MM-DDT00:00:00Z`, for floating/TZID `YYYY-MM-DDTHH:mm:ss` (no
  offset), for UTC `…Z` (`ics/dates.ts:29-50`). Public behaviour, must stay (profile A8).
- `existingValueAsIsoish` returns `YYYY-MM-DD` for DATE (not the Get form) because the value is
  fed back into `isoToIcsDate` / `isoToIcsDateTime` (`patchEvent.ts:83-95`). The value type removes
  this ISO round-trip: existing values stay values.
- Change detection compares `DATE|TZID|raw value` strings (`patchEvent.ts:76-81`); `IcsDateValue.equals`
  must match that exactly, or SEQUENCE bumps change (tests at `ics.patch.test.ts:90-130`).
- `assertIcsEndAfterStart` compares strings with `Z` stripped (`dates.ts:160-171`). Start and End
  always share one mode after `buildDtProp`, so a same-kind comparison is equivalent; the value
  type should refuse to compare different kinds rather than silently compare digits.
- `isoToFloatingIcsDateTimeInTzid` uses `Intl.DateTimeFormat` with `hourCycle: 'h23'` — keep this
  (no timezone library dependency, profile Q8).
- Codebase style: classes for clients (`DeckClient`, `FilesClient`), plain types + functions in
  `ics/`. An immutable class with static constructors fits both.

## What We're NOT Doing

- #60 timezone-only Update shift — fixed by PR #67 / its own change on top of this one.
- #121 Get Many filter (TZID read as UTC, first DTSTART may be in VTIMEZONE, recurrences) —
  `parseDtStartFromIcs` keeps its current semantics here; the method it calls is named so #121 can
  swap it.
- #61 Update Fields `allDay` default footgun — UI change, own issue/change.
- TZID wall-clock → instant resolution (`toInstant(tzid)`) — added by #60/#121 when they need it
  (profile S3).
- Moving the types to `nodes/shared/` for Tasks / Contacts — revisit when those CalDAV surfaces
  land (issue text, S3).
- `date_end` in Get output for DURATION-only events, RRULE / RECURRENCE-ID semantics, VTIMEZONE
  generation.

## Implementation Approach

Add the value type next to the code that uses it, test it on its own, then move callers one file at
a time with the existing suites as the regression net. Free functions in `dates.ts` that only wrap
the value type are deleted, not kept as aliases; tests that import them switch to the class. TEXT
helpers (`escapeIcsTextValue`, `unescapeIcsText`, `unfoldIcsContent`) stay in `dates.ts` — they are
not date logic; the file is renamed only if it ends up holding TEXT helpers alone (then `text.ts`).

## Critical Implementation Details

**Rebase with PR #67.** If #67 merges before Phase 2 lands, `floatingIcsToUtc` moves into
`IcsDateValue` as `toInstant()` (floating + TZID → UTC value) with its two DST tests, and the
`nextTzid` branch of `existingValueAsIsoish` becomes a call on the value. If this change merges
first, #67 rebases onto it the same way. Either order follows #58 (value class first); no behaviour
from #67 is dropped.

**Byte-identical output.** The ICS written for an unchanged property must keep its original params
and value. `IcsDateValue.toProperty()` is used only for properties the patch actually changes;
unchanged properties are left in the AST as parsed.

## Phase 1: IcsDateValue and event range

### Overview

Introduce the value type and the range helper with their own unit tests. No caller changes yet.

### Changes Required:

#### 1. Date value type

**File**: `nodes/NextcloudCalendar/ics/values/IcsDateValue.ts` (new)

**Intent**: One immutable representation of an ICS DATE or DATE-TIME, with every conversion the
Calendar node does today.

**Contract**:

- Kinds: `date` (all-day `YYYYMMDD`), `utc` (`…Z`), `floating` with optional `tzid`.
- Static constructors:
  - `fromProperty(prop: IcsProperty): IcsDateValue | undefined` — reads `VALUE=DATE`, bare
    8-digit values and `TZID`; returns `undefined` for values it cannot parse (callers keep the
    raw-string fallback the Get projection has today).
  - `fromInput(iso: string, mode: { allDay: boolean; tzid?: string }): IcsDateValue` — the n8n
    dateTime input rules of `isoToIcsDate`, `isoToIcsDateTime`, `isoToFloatingIcsDateTimeInTzid`,
    with the same error messages.
  - `fromInstant(date: Date): IcsDateValue` — UTC kind (DTSTAMP, CalDAV time-range stamps).
- Methods: `toIcsValue()`, `toProperty(name)` (`VALUE=DATE` / `TZID=` params), `toGetOutput()`
  (the `icsDateOrDateTimeToIso` strings), `withMode(mode)` (re-express an existing value as
  all-day or timed in a TZID — replaces the `existingValueAsIsoish` → `buildDtProp` round-trip and
  keeps its current wall-clock semantics), `addDays(n)` (DATE only), `equals(other)` (kind + tzid
  + digits, as `normalizeDateProp`), `isAfter(other)` (throws on mixed kinds),
  `wallClockAsUtcMs()` (today's `parseDtStartFromIcs` arithmetic, named for what it does).

#### 2. Event range rule

**File**: `nodes/NextcloudCalendar/ics/values/eventRange.ts` (new)

**Intent**: The exclusive DTEND rule in one place: for all-day, an End on the same date as Start
becomes Start + 1 day; then End must be after Start.

**Contract**: `resolveEventRange(start: IcsDateValue, end: IcsDateValue): { start; end }`; throws
the current `assertIcsEndAfterStart` message unchanged.

#### 3. Tests

**File**: `nodes/NextcloudCalendar/test/ics.values.test.ts` (new)

**Intent**: Cover each kind through parse → format → Get output, the input rules moved from
`ics.dates.test.ts`, `addDays` across month / year / leap day, `equals` with and without TZID,
mixed-kind comparison error, and `resolveEventRange` (same-day bump, end before start, equal
timed values).

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm run test`
- Lint passes: `npm run lint` and `npm run lint:safety`
- Build passes: `npm run build`

---

## Phase 2: Migrate Calendar callers

### Overview

Move Create, Update, Get projection and the Get Many DTSTART parser onto the value type, then
delete the free functions it replaces.

### Changes Required:

#### 1. Update patch

**File**: `nodes/NextcloudCalendar/ics/patchEvent.ts`

**Intent**: Replace `isAllDayProp`, `normalizeDateProp`, `existingValueAsIsoish`, `buildDtProp`
and `addOneIcsDate` with `IcsDateValue` + `resolveEventRange`. The guards (all-day → timed without
Start and End, missing DTSTART / DTEND, DURATION-only) keep their messages.

**Contract**: `patchEventCalendar` signature and result unchanged.

#### 2. Create

**File**: `nodes/NextcloudCalendar/ics/build.ts`

**Intent**: Build DTSTART / DTEND / DTSTAMP from `IcsDateValue` and validate through
`resolveEventRange`.

**Contract**: `buildMinimalEventCalendar` / `buildICalendarPayload` unchanged.

#### 3. Get projection and exports

**File**: `nodes/NextcloudCalendar/ics/index.ts`

**Intent**: `projectVEventVerbose` uses `fromProperty(...).toGetOutput()` for DTSTART, DTEND,
CREATED, LAST-MODIFIED, DTSTAMP and RECURRENCE-ID, falling back to the trimmed raw value when
parsing fails (today's behaviour). Export `IcsDateValue` and `resolveEventRange`; drop exports of
deleted functions.

#### 4. Get Many helpers

**File**: `nodes/NextcloudCalendar/GenericFunctions.ts`

**Intent**: `parseDtStartFromIcs` keeps its line lookup and result, but parses the value with
`IcsDateValue` and returns `wallClockAsUtcMs()`. `toCalDavUtcStamp` uses `fromInstant`.

**Contract**: both signatures and results unchanged; the doc comment points at #121 for the TZID
limitation.

#### 5. Remove replaced helpers

**File**: `nodes/NextcloudCalendar/ics/dates.ts`, `nodes/NextcloudCalendar/test/ics.dates.test.ts`

**Intent**: Delete the date functions now covered by the value type; keep TEXT helpers. Move any
remaining date assertions to `ics.values.test.ts`.

### Success Criteria:

#### Automated Verification:

- Existing Calendar suites pass with only import changes: `npm run test`
- No date regex outside the value module:
  `grep -rnE '\\d\{8\}|\\d\{4\}\)\(\\d\{2\}' nodes/NextcloudCalendar --include=*.ts | grep -v -e '/values/' -e '/test/'` prints nothing
- Lint passes: `npm run lint` and `npm run lint:safety`
- Build passes: `npm run build`

#### Manual Verification:

- Create, Update (all-day toggle, timezone) and Get on a live Nextcloud produce the same ICS and
  output as `main` (n8n-cli scenarios in `test/n8n-cli/calendar/`; needs a live instance)

---

## Phase 3: IcsDuration and DURATION-only events (provisional — PR thread Q1)

### Overview

Parse RFC 5545 `dur-value` and let Update change Start, All Day or Timezone on events that store
DURATION instead of DTEND.

### Changes Required:

#### 1. Duration value

**File**: `nodes/NextcloudCalendar/ics/values/IcsDuration.ts` (new)

**Intent**: Immutable duration: `parse(value)` for `[+-]P…W` / `P…DT…H…M…S`, `toIcsValue()`,
`isPositive()`, `isWholeDays()`, and `addTo(IcsDateValue)` (days and weeks nominal; hours,
minutes, seconds added to wall-clock digits for floating / TZID values).

#### 2. Patch rules

**File**: `nodes/NextcloudCalendar/ics/patchEvent.ts`

**Intent**: For a DURATION-only event and a patch without End:

- timed → timed (Start and/or Timezone): write new DTSTART, keep DURATION.
- → all-day with a whole-day DURATION: write DTSTART, keep DURATION.
- → all-day with a time-of-day DURATION: compute End = Start + DURATION, write DTEND through
  `resolveEventRange`, remove DURATION.
- zero or negative DURATION: clear error, nothing written.

End in the patch keeps today's rule (writes DTEND, removes DURATION). The all-day → timed guard
(Start and End required) still applies.

#### 3. Tests

**File**: `nodes/NextcloudCalendar/test/ics.values.test.ts`, `nodes/NextcloudCalendar/test/ics.patch.test.ts`

**Intent**: Duration parse/format/add cases; replace the "rejects date/timezone patches on
DURATION-only events" test with the four rules above.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm run test`
- Lint passes: `npm run lint` and `npm run lint:safety`
- Build passes: `npm run build`

---

## Testing Strategy

### Unit Tests:

- `IcsDateValue` and `IcsDuration` tested directly (production code, profile Q1).
- Existing `ics.patch.test.ts`, `ics.roundtrip.test.ts`, `GenericFunctions.test.ts`, `getAll.test.ts`
  are the regression net for Phase 2 and change only in imports.
- Run the date tests under a non-UTC host zone once (`TZ=America/Chicago npm run test`) to show the
  host timezone does not leak in.

### Integration Tests:

- `test/e2e/calendar-oauth2.e2e.test.ts` runs in CI (`e2e.yml`) unchanged.

### Manual Testing Steps:

1. Run the three `test/n8n-cli/calendar/` scenarios against a live Nextcloud on this branch and on
   `main`; compare the ICS stored.
2. (Phase 3) Create an event with DURATION in Nextcloud (import an `.ics`), change only its Start
   from n8n, check the length is kept.

## Performance Considerations

None: a handful of value objects per event.

## Migration Notes

No stored data changes. Phase 3 changes ICS only for DURATION-only events that today fail.

## References

- Feature issue: #59; parent #58; siblings #60 (PR #67), #61, #121
- Roadmap: `context/foundation/roadmap.md` (Investigations, "ICS date / duration value class")
- Prior change: `context/archive/2026-07-22-suite-partial-update/`
- ICS boundary: `context/changes/refactor-current-apis/plan.md` ("Calendar ICS boundary")

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: IcsDateValue and event range

#### Automated

- [ ] 1.1 Unit tests pass: `npm run test`
- [ ] 1.2 Lint passes: `npm run lint` and `npm run lint:safety`
- [ ] 1.3 Build passes: `npm run build`

### Phase 2: Migrate Calendar callers

#### Automated

- [ ] 2.1 Existing Calendar suites pass with only import changes: `npm run test`
- [ ] 2.2 No date regex outside the value module
- [ ] 2.3 Lint passes: `npm run lint` and `npm run lint:safety`
- [ ] 2.4 Build passes: `npm run build`

#### Manual

- [ ] 2.5 Create, Update and Get on a live Nextcloud match `main`

### Phase 3: IcsDuration and DURATION-only events

#### Automated

- [ ] 3.1 Unit tests pass: `npm run test`
- [ ] 3.2 Lint passes: `npm run lint` and `npm run lint:safety`
- [ ] 3.3 Build passes: `npm run build`
