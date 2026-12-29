import { findFirstVEvent, IcsDateValue, parseIcs, patchEventCalendar, serializeIcs } from '../ics';

const FIXED_NOW = new Date('2026-08-01T12:00:00.000Z');

const RICH_ICS = `BEGIN:VCALENDAR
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
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Reminder
TRIGGER:-PT15M
END:VALARM
END:VEVENT
END:VCALENDAR`;

function lastProp(name: string, icsOrAst: string | ReturnType<typeof parseIcs>) {
	const ast = typeof icsOrAst === 'string' ? parseIcs(icsOrAst) : icsOrAst;
	const vevent = findFirstVEvent(ast)!;
	const upper = name.toUpperCase();
	let found;
	for (const p of vevent.properties) {
		if (p.name.toUpperCase() === upper) found = p;
	}
	return found;
}

describe('Calendar ICS patchEventCalendar', () => {
	it('patches summary while preserving RRULE, ATTENDEE, VALARM, X-*, and UID', () => {
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(ast, { summary: 'New title' }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		expect(result.sequenceBumped).toBe(true);

		const vevent = findFirstVEvent(result.calendar)!;
		expect(vevent.properties.find((p) => p.name.toUpperCase() === 'UID')?.value).toBe(
			'rich-event-uid@example.com',
		);
		expect(vevent.properties.find((p) => p.name.toUpperCase() === 'SUMMARY')?.value).toBe(
			'New title',
		);
		expect(vevent.properties.find((p) => p.name.toUpperCase() === 'RRULE')?.value).toBe(
			'FREQ=WEEKLY;BYDAY=MO',
		);
		expect(vevent.properties.find((p) => p.name.toUpperCase() === 'X-CUSTOM-PROP')?.value).toBe(
			'preserve-me',
		);
		expect(
			vevent.properties.filter((p) => p.name.toUpperCase() === 'ATTENDEE').map((p) => p.value),
		).toEqual(['mailto:a@example.com']);
		expect(vevent.components.some((c) => c.name.toUpperCase() === 'VALARM')).toBe(true);
		expect(result.calendar.components.some((c) => c.name.toUpperCase() === 'VTIMEZONE')).toBe(true);

		const serialized = serializeIcs(result.calendar);
		expect(serialized).toMatch(/SUMMARY:New title/);
		expect(serialized).toMatch(/RRULE:FREQ=WEEKLY;BYDAY=MO/);
		expect(serialized).toMatch(/UID:rich-event-uid@example.com/);
		expect(serialized).toMatch(/BEGIN:VALARM/);
	});

	it('does not bump SEQUENCE on no-op (equal values) but still refreshes DTSTAMP', () => {
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(
			ast,
			{ summary: 'Rich, Event', location: 'HQ' },
			{ now: FIXED_NOW },
		);

		expect(result.changed).toBe(false);
		expect(result.sequenceBumped).toBe(false);
		expect(lastProp('SEQUENCE', result.calendar)?.value).toBe('2');
		expect(lastProp('DTSTAMP', result.calendar)?.value).toBe('20260801T120000Z');
	});

	it('bumps SEQUENCE on meaningful change (missing SEQUENCE treated as 0)', () => {
		const bare = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:bare@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Old
DTSTART:20260511T100000Z
DTEND:20260511T110000Z
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(bare);
		const result = patchEventCalendar(ast, { summary: 'New' }, { now: FIXED_NOW });

		expect(result.sequenceBumped).toBe(true);
		expect(lastProp('SEQUENCE', result.calendar)?.value).toBe('1');
		expect(lastProp('DTSTAMP', result.calendar)?.value).toBe('20260801T120000Z');
	});

	it('increments existing SEQUENCE on meaningful change', () => {
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(ast, { description: 'Changed' }, { now: FIXED_NOW });

		expect(result.sequenceBumped).toBe(true);
		expect(lastProp('SEQUENCE', result.calendar)?.value).toBe('3');
	});

	it('emits VALUE=DATE when switching to all-day', () => {
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(
			ast,
			{
				allDay: true,
				start: '2026-05-11T10:00:00Z',
				end: '2026-05-12T10:00:00Z',
			},
			{ now: FIXED_NOW },
		);

		expect(result.changed).toBe(true);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(dtStart.params.some((p) => p.name.toUpperCase() === 'VALUE' && p.value === 'DATE')).toBe(
			true,
		);
		expect(dtStart.value).toBe('20260511');
		expect(IcsDateValue.fromProperty(dtStart)?.tzid).toBeUndefined();

		const serialized = serializeIcs(result.calendar);
		expect(serialized).toMatch(/DTSTART;VALUE=DATE:20260511/);
		expect(serialized).toMatch(/DTEND;VALUE=DATE:20260512/);
	});

	it('bumps exclusive DTEND when same-day timed event becomes all-day without new dates', () => {
		// RICH_ICS is 10:00–11:00 same calendar day → DATE start/end would collide without +1 day.
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(ast, { allDay: true }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		const serialized = serializeIcs(result.calendar);
		expect(serialized).toMatch(/DTSTART;VALUE=DATE:20260511/);
		expect(serialized).toMatch(/DTEND;VALUE=DATE:20260512/);
	});

	it('preserves TZID on timed events when timezone field is unset', () => {
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(
			ast,
			{
				start: '2026-05-11T14:00:00',
				end: '2026-05-11T15:00:00',
			},
			{ now: FIXED_NOW },
		);

		expect(result.changed).toBe(true);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(IcsDateValue.fromProperty(dtStart)?.tzid).toBe('Europe/Warsaw');
		expect(dtStart.value).toBe('20260511T140000');
		expect(lastProp('UID', result.calendar)?.value).toBe('rich-event-uid@example.com');
	});

	it('applies timezone overlay when timezone field is set', () => {
		const timed = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:tz@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Meet
DTSTART:20260511T100000Z
DTEND:20260511T110000Z
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(timed);
		const result = patchEventCalendar(ast, { timezone: 'Europe/Berlin' }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(IcsDateValue.fromProperty(dtStart)?.tzid).toBe('Europe/Berlin');
		// 10:00 UTC on 2026-05-11 → 12:00 CEST in Europe/Berlin
		expect(dtStart.value).toBe('20260511T120000');
		expect(lastProp('DTEND', result.calendar)?.value).toBe('20260511T130000');
	});

	it('converts UTC Z start/end to wall-clock when preserving TZID', () => {
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(
			ast,
			{
				start: '2026-05-11T12:00:00.000Z',
				end: '2026-05-11T13:00:00.000Z',
			},
			{ now: FIXED_NOW },
		);

		expect(result.changed).toBe(true);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(IcsDateValue.fromProperty(dtStart)?.tzid).toBe('Europe/Warsaw');
		// 12:00 UTC → 14:00 CEST in Europe/Warsaw
		expect(dtStart.value).toBe('20260511T140000');
		expect(lastProp('DTEND', result.calendar)?.value).toBe('20260511T150000');
	});

	it('treats empty timezone as omit (keeps current TZID)', () => {
		const ast = parseIcs(RICH_ICS);
		const result = patchEventCalendar(ast, { timezone: '' }, { now: FIXED_NOW });

		expect(result.changed).toBe(false);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(IcsDateValue.fromProperty(dtStart)?.tzid).toBe('Europe/Warsaw');
		expect(dtStart.value).toBe('20260511T100000');
	});

	it('setProp collapses duplicate properties to a single value', () => {
		const dupes = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:dup@example.com
DTSTAMP:20260101T100000Z
SUMMARY:First
SUMMARY:Last
DTSTART:20260511T100000Z
DTEND:20260511T110000Z
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(dupes);
		const result = patchEventCalendar(ast, { summary: 'Patched' }, { now: FIXED_NOW });
		const vevent = findFirstVEvent(result.calendar)!;
		const summaries = vevent.properties.filter((p) => p.name.toUpperCase() === 'SUMMARY');
		expect(summaries).toHaveLength(1);
		expect(summaries[0].value).toBe('Patched');
		expect(lastProp('SUMMARY', result.calendar)?.value).toBe('Patched');
	});

	it('preserves LANGUAGE/ALTREP params when patching SUMMARY/DESCRIPTION/LOCATION', () => {
		const withParams = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:params@example.com
DTSTAMP:20260101T100000Z
SUMMARY;LANGUAGE=en:Old
DESCRIPTION;ALTREP="CID:desc":Keep params
LOCATION;LANGUAGE=pl:HQ
DTSTART:20260511T100000Z
DTEND:20260511T110000Z
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(withParams);
		patchEventCalendar(
			ast,
			{ summary: 'New', description: 'Updated', location: 'Office' },
			{ now: FIXED_NOW },
		);

		const summary = lastProp('SUMMARY', ast)!;
		expect(summary.value).toBe('New');
		expect(summary.params).toEqual([{ name: 'LANGUAGE', value: 'en' }]);
		const description = lastProp('DESCRIPTION', ast)!;
		expect(description.value).toBe('Updated');
		expect(description.params.some((p) => p.name.toUpperCase() === 'ALTREP')).toBe(true);
		const location = lastProp('LOCATION', ast)!;
		expect(location.value).toBe('Office');
		expect(location.params).toEqual([{ name: 'LANGUAGE', value: 'pl' }]);
	});

	it('keeps DURATION when a timed DURATION-only event changes timezone', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:PT1H
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		const result = patchEventCalendar(ast, { timezone: 'Europe/Berlin' }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(IcsDateValue.fromProperty(dtStart)?.tzid).toBe('Europe/Berlin');
		expect(dtStart.value).toBe('20260511T120000');
		expect(lastProp('DURATION', result.calendar)?.value).toBe('PT1H');
		expect(lastProp('DTEND', result.calendar)).toBeUndefined();
	});

	it('writes new DTSTART and keeps DURATION on a timed DURATION-only event', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration-start@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:PT1H
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		const result = patchEventCalendar(
			ast,
			{ start: '2026-05-11T14:00:00.000Z' },
			{ now: FIXED_NOW },
		);

		expect(result.changed).toBe(true);
		expect(lastProp('DTSTART', result.calendar)?.value).toBe('20260511T140000Z');
		expect(lastProp('DURATION', result.calendar)?.value).toBe('PT1H');
	});

	it('does not bump SEQUENCE when a kept DURATION is the only date-related field', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration-noop@example.com
DTSTAMP:20260101T100000Z
SEQUENCE:3
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:PT1H
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		const result = patchEventCalendar(
			ast,
			{ start: '2026-05-11T10:00:00.000Z' },
			{ now: FIXED_NOW },
		);

		expect(result.changed).toBe(false);
		expect(result.sequenceBumped).toBe(false);
		expect(lastProp('SEQUENCE', result.calendar)?.value).toBe('3');
		expect(lastProp('DURATION', result.calendar)?.value).toBe('PT1H');
	});

	it('keeps DURATION when converting to all-day with a whole-day duration', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration-allday@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:P2D
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		const result = patchEventCalendar(ast, { allDay: true }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(dtStart.params.some((p) => p.name.toUpperCase() === 'VALUE' && p.value === 'DATE')).toBe(
			true,
		);
		expect(dtStart.value).toBe('20260511');
		expect(lastProp('DURATION', result.calendar)?.value).toBe('P2D');
		expect(lastProp('DTEND', result.calendar)).toBeUndefined();
	});

	it('computes DTEND and removes DURATION for all-day with a time-of-day duration', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration-allday-hours@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:PT1H
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		const result = patchEventCalendar(ast, { allDay: true }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		const serialized = serializeIcs(result.calendar);
		expect(serialized).toMatch(/DTSTART;VALUE=DATE:20260511/);
		expect(serialized).toMatch(/DTEND;VALUE=DATE:20260512/);
		expect(serialized).not.toMatch(/DURATION:/);
	});

	it('rejects a zero or negative DURATION without writing date changes', () => {
		for (const duration of ['PT0S', '-PT1H']) {
			const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration-invalid@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:${duration}
END:VEVENT
END:VCALENDAR`;

			const ast = parseIcs(durationOnly);
			expect(() =>
				patchEventCalendar(ast, { timezone: 'Europe/Berlin' }, { now: FIXED_NOW }),
			).toThrow(/must be positive/);
			expect(lastProp('DTSTART', ast)?.value).toBe('20260511T100000Z');
			expect(lastProp('DURATION', ast)?.value).toBe(duration);
			expect(lastProp('DTEND', ast)).toBeUndefined();
		}
	});

	it('moves an all-day DURATION-only event and keeps DURATION', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration-allday-move@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART;VALUE=DATE:20260511
DURATION:P1D
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		const result = patchEventCalendar(ast, { start: '2026-05-14' }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		const serialized = serializeIcs(result.calendar);
		expect(serialized).toMatch(/DTSTART;VALUE=DATE:20260514/);
		expect(lastProp('DURATION', result.calendar)?.value).toBe('P1D');
		expect(lastProp('DTEND', result.calendar)).toBeUndefined();
	});

	it('rejects a malformed DURATION without writing date changes', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration-malformed@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:P1X
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		expect(() =>
			patchEventCalendar(ast, { timezone: 'Europe/Berlin' }, { now: FIXED_NOW }),
		).toThrow(/Invalid DURATION value: P1X/);
		expect(lastProp('DTSTART', ast)?.value).toBe('20260511T100000Z');
		expect(lastProp('DURATION', ast)?.value).toBe('P1X');
	});

	describe('DURATION rules by stored value and patch', () => {
		const UTC_START = 'DTSTART:20260511T100000Z';
		const storedEvent = (...lines: string[]) =>
			parseIcs(
				[
					'BEGIN:VCALENDAR',
					'BEGIN:VEVENT',
					'UID:duration-rules@example.com',
					'DTSTAMP:20260101T100000Z',
					...lines,
					'END:VEVENT',
					'END:VCALENDAR',
				].join('\r\n'),
			);
		const dateLines = (calendar: ReturnType<typeof parseIcs>) =>
			serializeIcs(calendar)
				.split('\r\n')
				.filter((line) => /^(DTSTART|DTEND|DURATION)/.test(line))
				.sort();

		it.each([
			{
				name: 'keeps a minutes-only DURATION when Start moves',
				stored: [UTC_START, 'DURATION:PT30M'],
				patch: { start: '2026-05-11T14:00:00Z' },
				expected: ['DTSTART:20260511T140000Z', 'DURATION:PT30M'],
			},
			{
				name: 'converts a minutes-only DURATION to one all-day date',
				stored: [UTC_START, 'DURATION:PT30M'],
				patch: { allDay: true },
				expected: ['DTEND;VALUE=DATE:20260512', 'DTSTART;VALUE=DATE:20260511'],
			},
			{
				name: 'rounds a DURATION of days and hours up for all-day',
				stored: [UTC_START, 'DURATION:P1DT2H'],
				patch: { allDay: true },
				expected: ['DTEND;VALUE=DATE:20260513', 'DTSTART;VALUE=DATE:20260511'],
			},
			{
				name: 'computes DTEND from the new Start when Start and All Day change together',
				stored: [UTC_START, 'DURATION:PT1H'],
				patch: { start: '2026-05-20', allDay: true },
				expected: ['DTEND;VALUE=DATE:20260521', 'DTSTART;VALUE=DATE:20260520'],
			},
			{
				name: 'writes DTEND for a stored all-day event with a time-of-day DURATION',
				stored: ['DTSTART;VALUE=DATE:20260511', 'DURATION:PT24H'],
				patch: { start: '2026-05-14' },
				expected: ['DTEND;VALUE=DATE:20260515', 'DTSTART;VALUE=DATE:20260514'],
			},
			{
				name: 'keeps the stored TZID when Start moves',
				stored: ['DTSTART;TZID=Europe/Warsaw:20260511T100000', 'DURATION:PT1H'],
				patch: { start: '2026-05-12T10:00:00Z' },
				expected: ['DTSTART;TZID=Europe/Warsaw:20260512T120000', 'DURATION:PT1H'],
			},
			{
				name: 'uses a stored DTEND before DURATION',
				stored: [UTC_START, 'DTEND:20260513T110000Z', 'DURATION:PT1H'],
				patch: { allDay: true },
				expected: ['DTEND;VALUE=DATE:20260513', 'DTSTART;VALUE=DATE:20260511'],
			},
			{
				name: 'removes a blank DTEND next to a kept DURATION',
				stored: [UTC_START, 'DTEND:', 'DURATION:PT1H'],
				patch: { start: '2026-05-11T14:00:00Z' },
				expected: ['DTSTART:20260511T140000Z', 'DURATION:PT1H'],
			},
		])('$name', ({ stored, patch, expected }) => {
			const ast = storedEvent(...stored);
			expect(patchEventCalendar(ast, patch, { now: FIXED_NOW }).changed).toBe(true);
			expect(dateLines(ast)).toEqual(expected);
			// The same patch again changes nothing.
			expect(patchEventCalendar(ast, patch, { now: FIXED_NOW }).changed).toBe(false);
			expect(dateLines(ast)).toEqual(expected);
		});

		it.each([
			{ stored: [UTC_START, 'DURATION:PT0S'], error: /must be positive/ },
			{ stored: [UTC_START, 'DURATION:-P1D'], error: /must be positive/ },
			{ stored: [UTC_START, 'DURATION:PT160000000H'], error: /out of range/ },
			{ stored: [UTC_START, `DURATION:PT${'9'.repeat(20)}H`], error: /out of range/ },
			{ stored: ['DURATION:PT1H'], error: /missing DTSTART/ },
		])('rejects All Day on $stored and leaves the dates alone', ({ stored, error }) => {
			const ast = storedEvent(...stored);
			const before = dateLines(ast);
			expect(() => patchEventCalendar(ast, { allDay: true }, { now: FIXED_NOW })).toThrow(error);
			expect(dateLines(ast)).toEqual(before);
		});
	});

	it('writes DTEND and removes DURATION when End is provided on a DURATION-only event', () => {
		const durationOnly = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:duration@end@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Dur
DTSTART:20260511T100000Z
DURATION:PT1H
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(durationOnly);
		const result = patchEventCalendar(ast, { end: '2026-05-11T12:00:00.000Z' }, { now: FIXED_NOW });

		expect(result.changed).toBe(true);
		expect(lastProp('DTEND', result.calendar)?.value).toBe('20260511T120000Z');
		expect(lastProp('DURATION', result.calendar)).toBeUndefined();
		expect(serializeIcs(result.calendar)).not.toMatch(/DURATION:/);
	});

	it('rejects turning off All Day without Start and End', () => {
		const allDay = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:allday@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Day
DTSTART;VALUE=DATE:20260511
DTEND;VALUE=DATE:20260512
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(allDay);
		expect(() => patchEventCalendar(ast, { allDay: false }, { now: FIXED_NOW })).toThrow(
			/Cannot turn off All Day without Start and End/,
		);
	});

	it('rejects timed Update when End is not after Start', () => {
		const ast = parseIcs(RICH_ICS);
		// Existing event is 10:00–11:00; move Start past End.
		expect(() =>
			patchEventCalendar(ast, { start: '2026-05-11T12:00:00' }, { now: FIXED_NOW }),
		).toThrow(/End must be after Start/);

		const ast2 = parseIcs(RICH_ICS);
		expect(() =>
			patchEventCalendar(ast2, { end: '2026-05-11T08:00:00' }, { now: FIXED_NOW }),
		).toThrow(/End must be after Start/);

		const ast3 = parseIcs(RICH_ICS);
		expect(() =>
			patchEventCalendar(
				ast3,
				{ start: '2026-05-11T10:00:00', end: '2026-05-11T10:00:00' },
				{ now: FIXED_NOW },
			),
		).toThrow(/End must be after Start/);
	});

	it('rejects all-day Update when End date is before Start', () => {
		const allDay = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:allday-invert@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Day
DTSTART;VALUE=DATE:20260511
DTEND;VALUE=DATE:20260512
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(allDay);
		expect(() =>
			patchEventCalendar(ast, { start: '2026-05-15', end: '2026-05-10' }, { now: FIXED_NOW }),
		).toThrow(/End must be after Start/);
	});

	it('converts all-day to timed when Start and End are provided', () => {
		const allDay = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:allday-timed@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Day
DTSTART;VALUE=DATE:20260511
DTEND;VALUE=DATE:20260512
END:VEVENT
END:VCALENDAR`;

		const ast = parseIcs(allDay);
		const result = patchEventCalendar(
			ast,
			{
				allDay: false,
				start: '2026-05-11T09:00:00.000Z',
				end: '2026-05-11T10:00:00.000Z',
			},
			{ now: FIXED_NOW },
		);

		expect(result.changed).toBe(true);
		const dtStart = lastProp('DTSTART', result.calendar)!;
		expect(dtStart.params.some((p) => p.name.toUpperCase() === 'VALUE')).toBe(false);
		expect(dtStart.value).toBe('20260511T090000Z');
		expect(lastProp('DTEND', result.calendar)?.value).toBe('20260511T100000Z');
	});

	it('keeps UID stable across patch', () => {
		const ast = parseIcs(RICH_ICS);
		patchEventCalendar(ast, { summary: 'x', location: 'y' }, { now: FIXED_NOW });
		expect(lastProp('UID', ast)?.value).toBe('rich-event-uid@example.com');
	});
});
