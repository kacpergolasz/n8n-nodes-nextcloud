# Calendar Get Many date filters — Implementation Plan

## Overview

Get Many with After/Before silently misses events. The node will trust the server's `time-range` result,
return one item per occurrence of a recurring event, apply Limit after sorting by start, and list calendar
objects whose href does not end in `.ics`.

## Current State Analysis

- `resources/event/getAll.ts:87-96` re-filters the server's REPORT result on `parseDtStartFromIcs`
  (`GenericFunctions.ts:376`), which takes the first `DTSTART` line in the whole document. For a TZID event
  that is the `VTIMEZONE` rule (year 1970), so the event is dropped. For a recurring event it is the series
  start. An event that began before After and is still running is dropped too.
- `getAll.ts:101` slices to Limit in server order, which is not chronological.
- `parseIcsEventVerbose` (`ics/index.ts:151`) projects only the first `VEVENT`.
- `GenericFunctions.ts:395` skips every href not ending in `.ics`; `buildEventUrl` (`:261`) always appends
  `.ics`, so such an object cannot be addressed by Get, Update or Delete either.
- `nodes/NextcloudCalendar/test/NextcloudCalendar.operations.test.ts:741` holds the skipped #121 test.
  The test at `:439` asserts the client-side filter and has to be rewritten.
- Sabre (Nextcloud's CalDAV server) source, read on 2026-12-31: `<cal:expand>` needs both `start` and `end`,
  works in `calendar-multiget` as well as `calendar-query`, converts every timed value to UTC, removes
  `VTIMEZONE`, and gives each generated occurrence a `RECURRENCE-ID`. It does this to non-recurring events
  too. All-day values stay `DATE`. `[UNVERIFIED ASSUMPTION]` Nextcloud 35 bundles the same behaviour; the
  recorded fixture and live e2e test in phase 2 check it.

## Desired End State

- With After and/or Before set, Get Many returns every event that overlaps the window, including TZID events
  and events already running at After.
- With both set, a recurring event yields one item per occurrence in the window, with `recurrence_id`.
- With only one set, a matching recurring event makes the item fail with a message asking for both. The node
  never invents a bound (Kacper, PR thread Q1).
- Filtered results are ordered by start, and Limit applies to that order.
- Calendar objects without the `.ics` suffix are listed, and their `eventId` works with Get, Update, Delete.
- The #121 test is unskipped and passes; `npm run lint`, `lint:safety`, `test`, `build` and the live e2e
  workflow are green.

### Key Discoveries:

- The server already matches by overlap and recurrence; the defect is the node undoing it.
- Expanding everything would change the output of ordinary TZID events (UTC, no `start_tzid`), so only
  recurring resources are expanded.
- `CALDAV_END_INCLUSIVE_SLACK_MS` (`getAll.ts:18`) stays: it keeps an event starting exactly at Before.

## What We're NOT Doing

- No client-side recurrence expansion and no new dependency.
- No editing or deleting a single occurrence: `eventId` names the whole series (follow-up).
- No change to unfiltered Get Many (no expansion, server order), apart from phase 3 listing more objects.
- No pagination envelope (#54), no TZID arithmetic fix for `DURATION` or Update (#60), no change to Get.

## Implementation Approach

Phase 1 removes the client filter and fixes ordering. Phase 2 adds a second request, `calendar-multiget`
with `<cal:expand>`, only for the recurring resources the query returned. Phase 3 handles suffix-less hrefs.

## Design Pattern

**Pattern**: `none`.

**Why here**: the change removes a filter and adds one request and a sort inside one operation. There is one
way to do each, so plain functions in the existing files are enough.

**Already used in**: request builders as plain functions, `resources/event/getAll.ts:21`.

## Critical Implementation Details

- **Fake server**: unit tests get canned replies, so they cannot prove that the server matches or expands
  correctly. They check the request and the handling of the reply; the live e2e test proves the behaviour.
- **Bare-name fallback (phase 3)**: `encodeURIComponent('..')` stays `..`, which resolves to the parent
  collection. The fallback must never run for `.` or `..`, or Delete could remove a calendar.

## Phase 1: Trust the server's time-range

### Overview

Events that overlap the window are all returned, in start order.

### Changes Required:

#### 1. Get Many

**File**: `nodes/NextcloudCalendar/resources/event/getAll.ts`

**Intent**: Drop the client-side `DTSTART` filter. When a bound is set, sort by start and then apply Limit.

**Contract**: Sort key is `max(start instant, After)`, so an event that began earlier does not push
upcoming ones out of the Limit. Start comes from the `VEVENT` without `RECURRENCE-ID` (else the first), and
that same `VEVENT` is the one projected. An event whose start is missing or unparseable is still returned,
sorted last. Ties keep server order. Unfiltered path unchanged.

#### 2. Start instant

**File**: `nodes/NextcloudCalendar/ics/values/IcsDateValue.ts`, `GenericFunctions.ts`

**Intent**: Give the sort a real instant for TZID values. Remove `parseDtStartFromIcs` and
`wallClockAsUtcMs` uses that only served the filter.

**Contract**: `toInstantMs()`: UTC and DATE values as today; floating with an IANA TZID converted through
`Intl`; floating without TZID or with an unknown one treated as UTC. `IcsDuration.addTo` still uses wall-clock
arithmetic and is left alone.

#### 3. Field help and tests

**File**: `resources/event/index.ts`, `test/NextcloudCalendar.operations.test.ts`, `test/GenericFunctions.test.ts`,
`ics.values.test.ts`, `test/e2e/calendar-getmany.e2e.test.ts` (new), `README.md`

**Intent**: After/Before now describe overlap ("events that end after After" / "start at or before Before").
Unskip the #121 test, rewrite the DTSTART-filter test, and add a live test with the issue's cases.

**Contract**: The live test runs a real workflow against Nextcloud with a TZID event late on the last day, an
event running across After, one inside and one outside the window, using the shared e2e session.

### Success Criteria:

#### Automated Verification:

- The #121 test is unskipped and passes: `npm test`
- Unit tests cover sort-then-Limit, the After clamp and `toInstantMs` around a DST change: `npm test`
- Lint and build pass: `npm run lint`, `npm run lint:safety`, `npm run build`
- Live e2e passes (label `e2e`): TZID and still-running events are returned, the outside one is not

---

## Phase 2: One item per occurrence

### Overview

With both bounds set, recurring events are expanded by the server. With one, they are an error.

### Changes Required:

#### 1. Expand request

**File**: `nodes/NextcloudCalendar/resources/event/getAll.ts`

**Intent**: After the query, collect resources with `RRULE`, `RDATE` or `RECURRENCE-ID` and fetch them again
expanded. Skip the request when there are none. When there are some and a bound is missing, throw before
sorting or Limit.

**Contract**: One `REPORT` `calendar-multiget` with the hrefs as received and
`<cal:calendar-data><cal:expand start end/></cal:calendar-data>`, the same stamps as the `time-range`.
Non-recurring items keep their stored form. An expanded resource with no `VEVENT` yields no item. With one
bound and at least one recurring resource in the reply, the item fails with `Set both After and Before to
include recurring events.` through the node's usual error path (so Continue On Fail applies). With one bound
and no recurring resource, results are returned as in phase 1; unfiltered Get Many never fails this way.

#### 2. Every VEVENT

**File**: `nodes/NextcloudCalendar/ics/index.ts`, `ics/parse.ts`

**Intent**: Project each `VEVENT` of an expanded resource.

**Contract**: One item per `VEVENT`, same `eventId` and `webUrl`, distinct `recurrence_id`. Sorting and Limit
apply to occurrences. Timed occurrences are UTC, without `start_tzid`.

#### 3. Fixture, tests, docs

**File**: `test/e2e/record-replies.e2e.test.ts`, `test/fixtures/replies/calendar/events.expand.xml` (new),
`test/NextcloudCalendar.operations.test.ts`, `test/e2e/calendar-getmany.e2e.test.ts`,
`resources/event/index.ts`, `README.md`

**Intent**: Record a real expanded reply (E2E workflow with `record_replies`), test against it, extend the
live test. The After/Before help text says recurring events need both, and that Update and Delete with an
occurrence's `eventId` act on the whole series.

**Contract**: Live cases: a yearly all-day series that began years earlier, a TZID weekly series across a DST
change, one excluded and one moved occurrence, and the error for After only and for Before only.

### Success Criteria:

#### Automated Verification:

- Unit tests cover the multiget body, one item per occurrence, Limit after expansion, the no-recurrence path,
  and one bound with and without a recurring resource: `npm test`
- Lint and build pass: `npm run lint`, `npm run lint:safety`, `npm run build`
- Live e2e passes with the recurrence cases, and the fixture is recorded from Nextcloud, not hand-written

---

## Phase 3: Objects without the `.ics` suffix

In scope for this change (Kacper, PR thread Q2).

### Overview

Imported events are listed and can be addressed by `eventId`.

### Changes Required:

#### 1. Listing and addressing

**File**: `nodes/NextcloudCalendar/GenericFunctions.ts`, `resources/event/{get,update,delete,getAll}.ts`

**Intent**: Accept any response that carries a `VEVENT`. Get, Update and Delete try `<eventId>.ics` first and,
on 404 only, the bare name. Update writes back to the URL its GET succeeded on, never to `<eventId>.ics`
after a fallback.

**Contract**: `eventId` is the file name without a trailing `.ics`, as today. No fallback for `.`, `..` or an
id already ending in `.ics`. `webUrl` uses the real file name. If both `x.ics` and `x` exist, `x.ics` wins.

### Success Criteria:

#### Automated Verification:

- Unit tests cover listing, the fallback for all three operations, no retry on other errors and no fallback
  for `.`/`..`: `npm test`
- Lint and build pass: `npm run lint`, `npm run lint:safety`, `npm run build`
- Live e2e passes: a suffix-less object is listed, read, updated and deleted

---

## Testing Strategy

### Unit Tests:

- Request bodies and reply handling through `runExecute`; `toInstantMs` in `ics.values.test.ts`.

### Integration Tests:

- `test/e2e/calendar-getmany.e2e.test.ts`, run by the E2E workflow (no Docker on the agent host).

## Performance Considerations

At most one extra request per item, only with both bounds and recurring events. Sabre refuses to expand past
3500 instances of a series; that error reaches the user unchanged.

## Migration Notes

Filtered Get Many returns more items than before (overlapping events, occurrences) and in a new order.
Filtering with only After or only Before now fails when a recurring event matches. Say both in the release
notes.

## References

- Issue #121 and its triage comment; RFC 4791 §9.6.5.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Trust the server's time-range

#### Automated

- [ ] 1.1 The #121 test is unskipped and passes
- [ ] 1.2 Unit tests cover sort-then-Limit, the After clamp and toInstantMs
- [ ] 1.3 Lint and build pass
- [ ] 1.4 Live e2e: TZID and still-running events returned, outside one not

### Phase 2: One item per occurrence

#### Automated

- [ ] 2.1 Unit tests cover multiget, occurrences, Limit and skip paths
- [ ] 2.2 Lint and build pass
- [ ] 2.3 Live e2e recurrence cases pass and the fixture is recorded

### Phase 3: Objects without the `.ics` suffix

#### Automated

- [ ] 3.1 Unit tests cover listing, fallback and its guards
- [ ] 3.2 Lint and build pass
- [ ] 3.3 Live e2e: suffix-less object listed, read, updated, deleted
