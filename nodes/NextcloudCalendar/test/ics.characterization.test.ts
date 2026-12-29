import { afterEach, beforeEach, vi } from 'vitest';

import {
	buildICalendarPayload,
	findFirstVEvent,
	parseIcs,
	patchEventCalendar,
	projectVEventVerbose,
	serializeIcs,
} from '../ics';

const FIXED_NOW = new Date('2026-08-01T12:00:00.000Z');

const UTC_EVENT = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:utc@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:UTC event
DTSTART:20260510T233000Z
DTEND:20260511T003000Z
END:VEVENT
END:VCALENDAR`;

const FLOATING_EVENT = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:floating@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:Floating event
DTSTART:20260511T100000
DTEND:20260511T110000
END:VEVENT
END:VCALENDAR`;

const TZID_EVENT = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:tzid@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:TZID event
DTSTART;TZID=Europe/Warsaw:20260511T100000
DTEND;TZID=Europe/Warsaw:20260511T110000
END:VEVENT
END:VCALENDAR`;

const ALL_DAY_EVENT = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:allday@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:All-day event
DTSTART;VALUE=DATE:20260511
DTEND;VALUE=DATE:20260512
END:VEVENT
END:VCALENDAR`;

const RICH_EVENT = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Example//EN
BEGIN:VTIMEZONE
TZID:Europe/Warsaw
BEGIN:STANDARD
DTSTART:19701025T030000
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:rich-event-uid@example.com
DTSTAMP:20260101T100000Z
CREATED:20260101T090000Z
LAST-MODIFIED:20260102T090000Z
SEQUENCE:2
SUMMARY:Rich\\, Event
DESCRIPTION:Keep me
LOCATION:HQ
DTSTART;TZID=Europe/Warsaw:20260511T100000
DTEND;TZID=Europe/Warsaw:20260511T110000
RRULE:FREQ=WEEKLY;BYDAY=MO
X-CUSTOM-PROP:preserve-me
ATTENDEE:mailto:a@example.com
ORGANIZER:mailto:boss@example.com
CATEGORIES:Work,Team
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Reminder
TRIGGER:-PT15M
END:VALARM
END:VEVENT
END:VCALENDAR`;

function patchSerialized(ics: string, patch: Parameters<typeof patchEventCalendar>[1]) {
	const result = patchEventCalendar(parseIcs(ics), patch, { now: FIXED_NOW });
	return {
		result,
		serialized: serializeIcs(result.calendar),
	};
}

function errorMessageOf(fn: () => unknown): string {
	try {
		fn();
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
	throw new Error('Expected the call to throw');
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(FIXED_NOW);
});

afterEach(() => {
	vi.useRealTimers();
});

describe('ICS characterization: Create', () => {
	it('serializes a timed event with description and location', () => {
		const payload = buildICalendarPayload(
			{
				summary: 'Standup',
				description: 'Daily sync',
				location: 'Room 1',
				start: '2026-05-10T09:00:00Z',
				end: '2026-05-10T09:30:00Z',
			},
			'fixed-uid@example.com',
		);
		expect(payload).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			PRODID:-//n8n//Nextcloud Calendar Node//EN
			BEGIN:VEVENT
			UID:fixed-uid@example.com
			DTSTAMP:20260801T120000Z
			DTSTART:20260510T090000Z
			DTEND:20260510T093000Z
			SUMMARY:Standup
			DESCRIPTION:Daily sync
			LOCATION:Room 1
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('accepts a mixed utc start / floating end pair', () => {
		const payload = buildICalendarPayload(
			{
				summary: 'Mixed pair',
				start: '2026-05-10T09:00:00Z',
				end: '2026-05-10T10:00:00',
			},
			'fixed-uid@example.com',
		);
		expect(payload).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			PRODID:-//n8n//Nextcloud Calendar Node//EN
			BEGIN:VEVENT
			UID:fixed-uid@example.com
			DTSTAMP:20260801T120000Z
			DTSTART:20260510T090000Z
			DTEND:20260510T100000
			SUMMARY:Mixed pair
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('locks the Create end-after-start guard message', () => {
		const message = errorMessageOf(() =>
			buildICalendarPayload(
				{
					summary: 'Inverted',
					start: '2026-05-11T10:00:00Z',
					end: '2026-05-11T08:00:00Z',
				},
				'fixed-uid@example.com',
			),
		);
		expect(message).toMatchInlineSnapshot(
			`"End must be after Start. Provide an End date/time later than Start (for all-day events, End is exclusive — use the day after the last day of the event)."`,
		);
	});

	it('locks the Create input conversion error messages', () => {
		expect(
			errorMessageOf(() =>
				buildICalendarPayload(
					{
						summary: 'Bad UTC',
						start: 'not-a-dateZ',
						end: '2026-05-11T10:00:00Z',
					},
					'fixed-uid@example.com',
				),
			),
		).toMatchInlineSnapshot(`"Invalid datetime for ICS conversion: not-a-dateZ"`);
		expect(
			errorMessageOf(() =>
				buildICalendarPayload(
					{
						summary: 'Bad floating',
						start: '2026-05-11',
						end: '2026-05-11T10:00:00Z',
					},
					'fixed-uid@example.com',
				),
			),
		).toMatchInlineSnapshot(`"Invalid floating datetime for ICS conversion: 2026-05-11"`);
	});
});

describe('ICS characterization: Update withMode table', () => {
	it('date → all-day stays unchanged', () => {
		const { result, serialized } = patchSerialized(ALL_DAY_EVENT, { allDay: true });
		expect(result.changed).toBe(false);
		expect(result.sequenceBumped).toBe(false);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:allday@example.com
			SEQUENCE:2
			SUMMARY:All-day event
			DTSTART;VALUE=DATE:20260511
			DTEND;VALUE=DATE:20260512
			DTSTAMP:20260801T120000Z
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('date → timed is rejected by the all-day guard', () => {
		const message = errorMessageOf(() =>
			patchEventCalendar(parseIcs(ALL_DAY_EVENT), { allDay: false }, { now: FIXED_NOW }),
		);
		expect(message).toMatchInlineSnapshot(
			`"Cannot turn off All Day without Start and End date/times. Provide Start and End under Update Fields as timed values, or leave All Day on."`,
		);
	});

	it('utc → all-day takes UTC date digits', () => {
		const { result, serialized } = patchSerialized(UTC_EVENT, { allDay: true });
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:utc@example.com
			SUMMARY:UTC event
			DTSTART;VALUE=DATE:20260510
			DTEND;VALUE=DATE:20260511
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('utc → timed without TZID stays utc', () => {
		const { result, serialized } = patchSerialized(UTC_EVENT, { allDay: false });
		expect(result.changed).toBe(false);
		expect(result.sequenceBumped).toBe(false);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:utc@example.com
			SEQUENCE:2
			SUMMARY:UTC event
			DTSTART:20260510T233000Z
			DTEND:20260511T003000Z
			DTSTAMP:20260801T120000Z
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('utc → timed in TZID projects through Intl', () => {
		const { result, serialized } = patchSerialized(UTC_EVENT, { timezone: 'Europe/Berlin' });
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:utc@example.com
			SUMMARY:UTC event
			DTSTART;TZID=Europe/Berlin:20260511T013000
			DTEND;TZID=Europe/Berlin:20260511T023000
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('floating without TZID → all-day uses date digits', () => {
		const { result, serialized } = patchSerialized(FLOATING_EVENT, { allDay: true });
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:floating@example.com
			SUMMARY:Floating event
			DTSTART;VALUE=DATE:20260511
			DTEND;VALUE=DATE:20260512
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('floating without TZID → timed without TZID stays unchanged', () => {
		const { result, serialized } = patchSerialized(FLOATING_EVENT, { allDay: false });
		expect(result.changed).toBe(false);
		expect(result.sequenceBumped).toBe(false);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:floating@example.com
			SEQUENCE:2
			SUMMARY:Floating event
			DTSTART:20260511T100000
			DTEND:20260511T110000
			DTSTAMP:20260801T120000Z
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('floating without TZID → timed in TZID keeps digits and adds TZID', () => {
		const { result, serialized } = patchSerialized(FLOATING_EVENT, { timezone: 'Europe/Berlin' });
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:floating@example.com
			SUMMARY:Floating event
			DTSTART;TZID=Europe/Berlin:20260511T100000
			DTEND;TZID=Europe/Berlin:20260511T110000
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('floating with TZID Y → all-day uses date digits', () => {
		const { result, serialized } = patchSerialized(TZID_EVENT, { allDay: true });
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:tzid@example.com
			SUMMARY:TZID event
			DTSTART;VALUE=DATE:20260511
			DTEND;VALUE=DATE:20260512
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('floating with TZID Y → timed without TZID keeps TZID Y', () => {
		const { result, serialized } = patchSerialized(TZID_EVENT, { timezone: '' });
		expect(result.changed).toBe(false);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:tzid@example.com
			SEQUENCE:2
			SUMMARY:TZID event
			DTSTART;TZID=Europe/Warsaw:20260511T100000
			DTEND;TZID=Europe/Warsaw:20260511T110000
			DTSTAMP:20260801T120000Z
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('floating with TZID Y → timed in TZID X keeps digits and rebinds TZID', () => {
		const { result, serialized } = patchSerialized(TZID_EVENT, { timezone: 'Europe/Berlin' });
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:tzid@example.com
			SUMMARY:TZID event
			DTSTART;TZID=Europe/Berlin:20260511T100000
			DTEND;TZID=Europe/Berlin:20260511T110000
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});
});

describe('ICS characterization: Update pairs, bumps, no-op and guards', () => {
	it('accepts a utc start over a stored floating DTEND without TZID', () => {
		const { result, serialized } = patchSerialized(FLOATING_EVENT, {
			start: '2026-05-11T08:00:00Z',
		});
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:floating@example.com
			SUMMARY:Floating event
			DTEND:20260511T110000
			DTSTART:20260511T080000Z
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('bumps same-day all-day DTEND to the exclusive next day', () => {
		const { result, serialized } = patchSerialized(ALL_DAY_EVENT, {
			start: '2026-05-13',
			end: '2026-05-13',
		});
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:allday@example.com
			SUMMARY:All-day event
			DTSTART;VALUE=DATE:20260513
			DTEND;VALUE=DATE:20260514
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('does not bump SEQUENCE on a no-op patch but refreshes DTSTAMP', () => {
		const { result, serialized } = patchSerialized(RICH_EVENT, {
			summary: 'Rich, Event',
			location: 'HQ',
		});
		expect(result.changed).toBe(false);
		expect(result.sequenceBumped).toBe(false);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			PRODID:-//Example//EN
			BEGIN:VTIMEZONE
			TZID:Europe/Warsaw
			BEGIN:STANDARD
			DTSTART:19701025T030000
			TZOFFSETFROM:+0200
			TZOFFSETTO:+0100
			END:STANDARD
			END:VTIMEZONE
			BEGIN:VEVENT
			UID:rich-event-uid@example.com
			CREATED:20260101T090000Z
			LAST-MODIFIED:20260102T090000Z
			SEQUENCE:2
			SUMMARY:Rich\\, Event
			DESCRIPTION:Keep me
			LOCATION:HQ
			DTSTART;TZID=Europe/Warsaw:20260511T100000
			DTEND;TZID=Europe/Warsaw:20260511T110000
			RRULE:FREQ=WEEKLY;BYDAY=MO
			X-CUSTOM-PROP:preserve-me
			ATTENDEE:mailto:a@example.com
			ORGANIZER:mailto:boss@example.com
			CATEGORIES:Work,Team
			DTSTAMP:20260801T120000Z
			BEGIN:VALARM
			ACTION:DISPLAY
			DESCRIPTION:Reminder
			TRIGGER:-PT15M
			END:VALARM
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('locks the DURATION-only guard message', () => {
		const durationOnly = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:duration@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:PT1H
END:VEVENT
END:VCALENDAR`;
		const message = errorMessageOf(() =>
			patchEventCalendar(parseIcs(durationOnly), { timezone: 'Europe/Berlin' }, { now: FIXED_NOW }),
		);
		expect(message).toMatchInlineSnapshot(
			`"This calendar event uses DURATION instead of DTEND. Update Fields cannot change Start, End, All Day, or Timezone unless you also set End (which writes DTEND and removes DURATION). Add End under Update Fields, or open the event in Nextcloud Calendar so it is stored with DTEND instead of DURATION. Summary, Description, and Location updates still work."`,
		);
	});

	it('locks the missing DTEND guard message', () => {
		const missingEnd = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:noend@example.com
DTSTAMP:20260101T100000Z
SUMMARY:No end
DTSTART:20260511T100000Z
END:VEVENT
END:VCALENDAR`;
		const message = errorMessageOf(() =>
			patchEventCalendar(parseIcs(missingEnd), { timezone: 'Europe/Berlin' }, { now: FIXED_NOW }),
		);
		expect(message).toMatchInlineSnapshot(
			`"Cannot apply Start, End, All Day, or Timezone: the event is missing DTEND. Provide the missing value(s) under Update Fields, or ensure the stored ICS includes DTSTART and DTEND."`,
		);
	});

	it('locks the missing DTSTART guard message', () => {
		const missingStart = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:nostart@example.com
DTSTAMP:20260101T100000Z
SUMMARY:No start
DTEND:20260511T110000Z
END:VEVENT
END:VCALENDAR`;
		const message = errorMessageOf(() =>
			patchEventCalendar(parseIcs(missingStart), { timezone: 'Europe/Berlin' }, { now: FIXED_NOW }),
		);
		expect(message).toMatchInlineSnapshot(
			`"Cannot apply Start, End, All Day, or Timezone: the event is missing DTSTART. Provide the missing value(s) under Update Fields, or ensure the stored ICS includes DTSTART and DTEND."`,
		);
	});

	it('locks the missing DTSTART and DTEND guard message', () => {
		const missingBoth = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:nodates@example.com
DTSTAMP:20260101T100000Z
SUMMARY:No dates
END:VEVENT
END:VCALENDAR`;
		const message = errorMessageOf(() =>
			patchEventCalendar(parseIcs(missingBoth), { timezone: 'Europe/Berlin' }, { now: FIXED_NOW }),
		);
		expect(message).toMatchInlineSnapshot(
			`"Cannot apply Start, End, All Day, or Timezone: the event is missing DTSTART and DTEND. Provide the missing value(s) under Update Fields, or ensure the stored ICS includes DTSTART and DTEND."`,
		);
	});

	it('locks the Update end-after-start guard message', () => {
		const timedMessage = errorMessageOf(() =>
			patchEventCalendar(
				parseIcs(TZID_EVENT),
				{ start: '2026-05-11T12:00:00' },
				{ now: FIXED_NOW },
			),
		);
		expect(timedMessage).toMatchInlineSnapshot(
			`"End must be after Start. Provide an End date/time later than Start (for all-day events, End is exclusive — use the day after the last day of the event)."`,
		);
		const allDayMessage = errorMessageOf(() =>
			patchEventCalendar(
				parseIcs(ALL_DAY_EVENT),
				{ start: '2026-05-15', end: '2026-05-10' },
				{ now: FIXED_NOW },
			),
		);
		expect(allDayMessage).toMatchInlineSnapshot(
			`"End must be after Start. Provide an End date/time later than Start (for all-day events, End is exclusive — use the day after the last day of the event)."`,
		);
	});
});

describe('ICS characterization: Get projection', () => {
	it('projects a rich event', () => {
		const vevent = findFirstVEvent(parseIcs(RICH_EVENT));
		expect(vevent).toBeDefined();
		expect(projectVEventVerbose(vevent!)).toMatchInlineSnapshot(`
			{
			  "attendees": [
			    "mailto:a@example.com",
			  ],
			  "categories": [
			    "Work",
			    "Team",
			  ],
			  "created_at": "2026-01-01T09:00:00Z",
			  "date_end": "2026-05-11T11:00:00",
			  "date_start": "2026-05-11T10:00:00",
			  "description": "Keep me",
			  "dtstamp": "2026-01-01T10:00:00Z",
			  "end_tzid": "Europe/Warsaw",
			  "location": "HQ",
			  "organizer": "mailto:boss@example.com",
			  "recurrence_rule": "FREQ=WEEKLY;BYDAY=MO",
			  "sequence": 2,
			  "start_tzid": "Europe/Warsaw",
			  "summary": "Rich, Event",
			  "updated_at": "2026-01-02T09:00:00Z",
			}
		`);
	});

	it('projects an all-day event', () => {
		const vevent = findFirstVEvent(parseIcs(ALL_DAY_EVENT));
		expect(vevent).toBeDefined();
		expect(projectVEventVerbose(vevent!)).toMatchInlineSnapshot(`
			{
			  "date_end": "2026-05-12T00:00:00Z",
			  "date_start": "2026-05-11T00:00:00Z",
			  "dtstamp": "2026-01-01T10:00:00Z",
			  "sequence": 2,
			  "summary": "All-day event",
			}
		`);
	});
});

describe('ICS characterization: edge cases Phase 2 must keep', () => {
	it('treats a VALUE=DATE param on a DATE-TIME value as all-day in Update', () => {
		const mislabelled = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:value-date@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:Mislabelled
DTSTART;VALUE=DATE:20260511T100000
DTEND;VALUE=DATE:20260511T110000
END:VEVENT
END:VCALENDAR`;
		const { result, serialized } = patchSerialized(mislabelled, { timezone: 'Europe/Berlin' });
		expect(result.changed).toBe(true);
		expect(serialized).toMatchInlineSnapshot(`
			"BEGIN:VCALENDAR
			VERSION:2.0
			BEGIN:VEVENT
			UID:value-date@example.com
			SUMMARY:Mislabelled
			DTSTART;VALUE=DATE:20260511
			DTEND;VALUE=DATE:20260512
			DTSTAMP:20260801T120000Z
			SEQUENCE:3
			END:VEVENT
			END:VCALENDAR"
		`);
	});

	it('locks the error for a stored DATE DTEND under a timed DTSTART', () => {
		const mixed = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:mixed@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Mixed
DTSTART:20260511T100000
DTEND;VALUE=DATE:20260512
END:VEVENT
END:VCALENDAR`;
		const message = errorMessageOf(() =>
			patchEventCalendar(parseIcs(mixed), { timezone: 'Europe/Berlin' }, { now: FIXED_NOW }),
		);
		expect(message).toMatchInlineSnapshot(
			`"Invalid floating datetime for ICS conversion: 2026-05-12"`,
		);
	});

	it('rejects a stored UTC value that is not a real instant', () => {
		const messageFor = (dtend: string) =>
			errorMessageOf(() =>
				patchSerialized(UTC_EVENT.replace('DTEND:20260511T003000Z', `DTEND:${dtend}`), {
					timezone: 'Europe/Warsaw',
				}),
			);
		expect(messageFor('20260511T250000Z')).toMatchInlineSnapshot(
			`"Invalid datetime for timezone conversion: 2026-05-11T25:00:00Z"`,
		);
		expect(messageFor('20261231T235960Z')).toMatchInlineSnapshot(
			`"Invalid datetime for timezone conversion: 2026-12-31T23:59:60Z"`,
		);
	});

	it('projects RECURRENCE-ID and falls back to raw values it cannot parse', () => {
		const override = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:override@example.com
DTSTAMP:20260101T100000Z
CREATED:20260101T090000z
RECURRENCE-ID;TZID=Europe/Warsaw:20260518T100000
DTSTART;TZID=Europe/Warsaw:20260518T120000
DTEND:not-a-date
SUMMARY:Override
END:VEVENT
END:VCALENDAR`;
		const vevent = findFirstVEvent(parseIcs(override));
		expect(vevent).toBeDefined();
		expect(projectVEventVerbose(vevent!)).toMatchInlineSnapshot(`
			{
			  "created_at": "20260101T090000z",
			  "date_end": "not-a-date",
			  "date_start": "2026-05-18T12:00:00",
			  "dtstamp": "2026-01-01T10:00:00Z",
			  "recurrence_id": "2026-05-18T10:00:00",
			  "recurrence_id_tzid": "Europe/Warsaw",
			  "start_tzid": "Europe/Warsaw",
			  "summary": "Override",
			}
		`);
	});
});

describe('ICS characterization: stored TZID params (phase 2 review F1, F2)', () => {
	it('drops a DTEND TZID when DTSTART has none (target mode decides the TZID)', () => {
		const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:end-tzid@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:End TZID only
DTSTART:20260511T100000
DTEND;TZID=Europe/Warsaw:20260511T110000
END:VEVENT
END:VCALENDAR`;
		const { result, serialized } = patchSerialized(ics, { start: '2026-05-11T09:00:00' });
		expect(result.changed).toBe(true);
		expect(serialized).toMatch(/^DTSTART:20260511T090000\r?$/m);
		expect(serialized).toMatch(/^DTEND:20260511T110000\r?$/m);
		expect(serialized).not.toMatch(/;TZID=/);
	});

	it('rewrites an all-day DTSTART carrying a stray TZID without it', () => {
		const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:date-tzid@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:All-day with TZID
DTSTART;TZID=Europe/Warsaw;VALUE=DATE:20260511
DTEND;VALUE=DATE:20260512
END:VEVENT
END:VCALENDAR`;
		const { result, serialized } = patchSerialized(ics, { allDay: true });
		expect(result.changed).toBe(true);
		expect(serialized).toMatch(/^DTSTART;VALUE=DATE:20260511\r?$/m);
		expect(serialized).toMatch(/^DTEND;VALUE=DATE:20260512\r?$/m);
		expect(serialized).not.toMatch(/;TZID=/);
	});

	it('keeps the DTSTART TZID when the stored DTSTART value does not parse', () => {
		const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:raw-start@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:Raw start
DTSTART;TZID=Europe/Warsaw:2026-05-11T10:00:00
DTEND;TZID=Europe/Warsaw:20260511T110000
END:VEVENT
END:VCALENDAR`;
		const { result, serialized } = patchSerialized(ics, { end: '2026-05-11T12:00:00' });
		expect(result.changed).toBe(true);
		expect(serialized).toMatch(/^DTSTART;TZID=Europe\/Warsaw:20260511T100000\r?$/m);
		expect(serialized).toMatch(/^DTEND;TZID=Europe\/Warsaw:20260511T120000\r?$/m);
	});

	it('projects start_tzid even when the DTSTART value does not parse', () => {
		const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:raw-get@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Raw get
DTSTART;TZID=Europe/Warsaw:20260511T1000
END:VEVENT
END:VCALENDAR`;
		const vevent = findFirstVEvent(parseIcs(ics));
		expect(vevent).toBeDefined();
		const projected = projectVEventVerbose(vevent!);
		expect(projected.date_start).toBe('20260511T1000');
		expect(projected.start_tzid).toBe('Europe/Warsaw');
	});
});

describe('ICS characterization: VALUE=DATE on a DATE-TIME (phase 2 technical review)', () => {
	it('rewrites both dates without VALUE=DATE when All Day is turned off with the same digits', () => {
		const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:value-date@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:2
SUMMARY:Mislabelled
DTSTART;VALUE=DATE:20260511T100000
DTEND;VALUE=DATE:20260511T110000
END:VEVENT
END:VCALENDAR`;
		const { result, serialized } = patchSerialized(ics, {
			allDay: false,
			start: '2026-05-11T10:00:00',
			end: '2026-05-11T11:00:00',
		});
		expect(result.changed).toBe(true);
		expect(serialized).toMatch(/^DTSTART:20260511T100000\r?$/m);
		expect(serialized).toMatch(/^DTEND:20260511T110000\r?$/m);
	});
});
