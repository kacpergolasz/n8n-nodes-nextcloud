import type { IcsProperty } from '../ics/types';
import { IcsDateValue } from '../ics/values/IcsDateValue';
import { IcsDuration } from '../ics/values/IcsDuration';
import { resolveEventRange } from '../ics/values/eventRange';

function prop(value: string, params: IcsProperty['params'] = []): IcsProperty {
	return { name: 'DTSTART', params, value };
}

function valueFromProperty(value: string, params: IcsProperty['params'] = []): IcsDateValue {
	const parsed = IcsDateValue.fromProperty(prop(value, params));
	if (!parsed) throw new Error(`Expected property ${value} to parse`);
	return parsed;
}

describe('IcsDateValue.fromProperty', () => {
	it('parses VALUE=DATE and bare 8-digit values as all-day dates', () => {
		const withParam = valueFromProperty('20260510', [{ name: 'VALUE', value: 'DATE' }]);
		expect(withParam.kind).toBe('date');
		expect(withParam.toIcsValue()).toBe('20260510');
		expect(withParam.toProperty('DTSTART')).toEqual({
			name: 'DTSTART',
			params: [{ name: 'VALUE', value: 'DATE' }],
			value: '20260510',
		});
		expect(withParam.toGetOutput()).toBe('2026-05-10T00:00:00Z');

		const bare = valueFromProperty('20260510');
		expect(bare.kind).toBe('date');
		expect(bare.equals(withParam)).toBe(true);
	});

	it('parses UTC DATE-TIME', () => {
		const value = valueFromProperty('20260510T090000Z');
		expect(value.kind).toBe('utc');
		expect(value.toIcsValue()).toBe('20260510T090000Z');
		expect(value.toProperty('DTSTART')).toEqual({
			name: 'DTSTART',
			params: [],
			value: '20260510T090000Z',
		});
		expect(value.toGetOutput()).toBe('2026-05-10T09:00:00Z');
	});

	it('parses floating DATE-TIME without TZID', () => {
		const value = valueFromProperty('20260510T090000');
		expect(value.kind).toBe('floating');
		expect(value.tzid).toBeUndefined();
		expect(value.toIcsValue()).toBe('20260510T090000');
		expect(value.toProperty('DTSTART')).toEqual({
			name: 'DTSTART',
			params: [],
			value: '20260510T090000',
		});
		expect(value.toGetOutput()).toBe('2026-05-10T09:00:00');
	});

	it('parses floating DATE-TIME with TZID', () => {
		const value = valueFromProperty('20260510T090000', [{ name: 'TZID', value: 'Europe/Warsaw' }]);
		expect(value.kind).toBe('floating');
		expect(value.tzid).toBe('Europe/Warsaw');
		expect(value.toIcsValue()).toBe('20260510T090000');
		expect(value.toProperty('DTSTART')).toEqual({
			name: 'DTSTART',
			params: [{ name: 'TZID', value: 'Europe/Warsaw' }],
			value: '20260510T090000',
		});
		expect(value.toGetOutput()).toBe('2026-05-10T09:00:00');
	});

	it('keeps non-zero seconds in every representation', () => {
		const value = valueFromProperty('20260510T090745Z');
		expect(value.toIcsValue()).toBe('20260510T090745Z');
		expect(value.toGetOutput()).toBe('2026-05-10T09:07:45Z');
		expect(value.wallClockAsUtcMs()).toBe(Date.UTC(2026, 4, 10, 9, 7, 45, 0));
	});

	it('trims the value and TZID, and reads the TZID param name in any case', () => {
		const value = valueFromProperty(' 20260510T090000 ', [
			{ name: 'Tzid', value: ' Europe/Warsaw ' },
		]);
		expect(value.toIcsValue()).toBe('20260510T090000');
		expect(value.tzid).toBe('Europe/Warsaw');
	});

	it('returns undefined for unparseable values', () => {
		expect(IcsDateValue.fromProperty(prop('2026-05-10T09:00:00Z'))).toBeUndefined();
		expect(IcsDateValue.fromProperty(prop('not-a-date'))).toBeUndefined();
		expect(IcsDateValue.fromProperty(prop(''))).toBeUndefined();
	});

	it('projects DATE and UTC datetime through toGetOutput', () => {
		expect(valueFromProperty('20260510', [{ name: 'VALUE', value: 'DATE' }]).toGetOutput()).toBe(
			'2026-05-10T00:00:00Z',
		);
		expect(valueFromProperty('20260510T090000Z').toGetOutput()).toBe('2026-05-10T09:00:00Z');
	});
});

describe('IcsDateValue.fromInput', () => {
	it('converts typical n8n UTC dateTime (ms + Z)', () => {
		const value = IcsDateValue.fromInput('2026-05-10T09:00:00.000Z', { allDay: false });
		expect(value.kind).toBe('utc');
		expect(value.toIcsValue()).toBe('20260510T090000Z');
	});

	it('converts offset ISO to UTC Z DATE-TIME', () => {
		expect(
			IcsDateValue.fromInput('2026-05-10T09:00:00+02:00', { allDay: false }).toIcsValue(),
		).toBe('20260510T070000Z');
		expect(
			IcsDateValue.fromInput('2026-05-10T09:00:00-05:00', { allDay: false }).toIcsValue(),
		).toBe('20260510T140000Z');
	});

	it('normalizes fractional seconds longer than ms', () => {
		expect(
			IcsDateValue.fromInput('2026-05-10T09:00:00.123456Z', { allDay: false }).toIcsValue(),
		).toBe('20260510T090000Z');
	});

	it('keeps floating wall-clock without Z', () => {
		const value = IcsDateValue.fromInput('2026-05-10T09:00:00', { allDay: false });
		expect(value.kind).toBe('floating');
		expect(value.toIcsValue()).toBe('20260510T090000');
		expect(value.tzid).toBeUndefined();
	});

	it.each([
		['padded', ' 2026-05-10T09:00:00 ', false, '20260510T090000'],
		['fractional floating', '2026-05-10T09:00:00.123', false, '20260510T090000'],
		['offset without a colon', '2026-05-10T09:00:00+0200', false, '20260510T070000Z'],
		['compact, all-day', '20260510T090000', true, '20260510'],
	])('accepts %s input', (_name, iso, allDay, expected) => {
		expect(IcsDateValue.fromInput(iso, { allDay }).toIcsValue()).toBe(expected);
	});

	it('rejects invalid datetime input with the existing messages', () => {
		expect(() => IcsDateValue.fromInput('not-a-dateZ', { allDay: false })).toThrow(
			/Invalid datetime for ICS conversion/,
		);
		expect(() => IcsDateValue.fromInput('2026-05-10', { allDay: false })).toThrow(
			/Invalid floating datetime for ICS conversion/,
		);
	});

	it('converts all-day input from ISO date, ISO datetime, and bare DATE digits', () => {
		expect(IcsDateValue.fromInput('2026-05-10', { allDay: true }).toIcsValue()).toBe('20260510');
		expect(IcsDateValue.fromInput('2026-05-10T09:00:00Z', { allDay: true }).toIcsValue()).toBe(
			'20260510',
		);
		expect(IcsDateValue.fromInput('20260510', { allDay: true }).toIcsValue()).toBe('20260510');
		const date = IcsDateValue.fromInput('2026-05-10T09:00:00Z', { allDay: true });
		expect(date.kind).toBe('date');
		expect(date.tzid).toBeUndefined();
	});

	it('projects UTC/offset input into a target TZID as wall-clock floating digits', () => {
		const value = IcsDateValue.fromInput('2026-05-11T10:00:00Z', {
			allDay: false,
			tzid: 'Europe/Berlin',
		});
		expect(value.kind).toBe('floating');
		expect(value.tzid).toBe('Europe/Berlin');
		// 10:00 UTC on 2026-05-11 → 12:00 CEST in Europe/Berlin.
		expect(value.toIcsValue()).toBe('20260511T120000');
	});

	it('keeps floating digits and binds them to the target TZID', () => {
		const value = IcsDateValue.fromInput('2026-05-11T14:00:00', {
			allDay: false,
			tzid: 'Europe/Warsaw',
		});
		expect(value.kind).toBe('floating');
		expect(value.tzid).toBe('Europe/Warsaw');
		expect(value.toIcsValue()).toBe('20260511T140000');
	});

	it('rejects invalid input when a TZID is requested', () => {
		expect(() =>
			IcsDateValue.fromInput('not-a-dateZ', { allDay: false, tzid: 'Europe/Warsaw' }),
		).toThrow(/Invalid datetime for timezone conversion/);
	});
});

describe('IcsDateValue.fromInstant', () => {
	it('formats a JS instant as UTC DATE-TIME', () => {
		const value = IcsDateValue.fromInstant(new Date('2026-05-10T09:00:00.123Z'));
		expect(value.kind).toBe('utc');
		expect(value.toIcsValue()).toBe('20260510T090000Z');
		expect(value.toGetOutput()).toBe('2026-05-10T09:00:00Z');
	});
});

describe('IcsDateValue.withMode', () => {
	it('keeps a date unchanged for all-day', () => {
		const date = valueFromProperty('20260510', [{ name: 'VALUE', value: 'DATE' }]);
		const result = date.withMode({ allDay: true });
		expect(result.equals(date)).toBe(true);
		expect(result.toIcsValue()).toBe('20260510');
	});

	it('utc → all-day takes the UTC date digits', () => {
		const utc = valueFromProperty('20260510T233000Z');
		expect(utc.withMode({ allDay: true }).toIcsValue()).toBe('20260510');
	});

	it('utc → timed without TZID stays utc', () => {
		const utc = valueFromProperty('20260510T233000Z');
		const result = utc.withMode({ allDay: false });
		expect(result.kind).toBe('utc');
		expect(result.toIcsValue()).toBe('20260510T233000Z');
	});

	it('utc → timed in TZID projects through Intl', () => {
		const utc = valueFromProperty('20260510T233000Z');
		const result = utc.withMode({ allDay: false, tzid: 'Europe/Warsaw' });
		expect(result.kind).toBe('floating');
		expect(result.tzid).toBe('Europe/Warsaw');
		// 23:30 UTC on 2026-05-10 → 01:30 CEST on 2026-05-11.
		expect(result.toIcsValue()).toBe('20260511T013000');
	});

	it.each(['20261301T100000Z', '20261231T235960Z', '20260511T250000Z'])(
		'rejects the impossible utc value %s instead of rolling it over',
		(stored) => {
			const utc = valueFromProperty(stored);
			expect(() => utc.withMode({ allDay: false, tzid: 'Europe/Warsaw' })).toThrow(
				/Invalid datetime for timezone conversion/,
			);
			expect(() => utc.withMode({ allDay: false })).toThrow(/Invalid datetime for ICS conversion/);
		},
	);

	it('floating without TZID → all-day uses its date digits', () => {
		const floating = valueFromProperty('20260510T233000');
		expect(floating.withMode({ allDay: true }).toIcsValue()).toBe('20260510');
	});

	it('floating without TZID → timed without TZID stays unchanged', () => {
		const floating = valueFromProperty('20260510T233000');
		const result = floating.withMode({ allDay: false });
		expect(result.kind).toBe('floating');
		expect(result.tzid).toBeUndefined();
		expect(result.toIcsValue()).toBe('20260510T233000');
	});

	it('floating without TZID → timed in TZID keeps digits and adds TZID', () => {
		const floating = valueFromProperty('20260510T233000');
		const result = floating.withMode({ allDay: false, tzid: 'Europe/Berlin' });
		expect(result.tzid).toBe('Europe/Berlin');
		expect(result.toIcsValue()).toBe('20260510T233000');
	});

	it('floating with TZID Y → all-day uses its date digits', () => {
		const floating = valueFromProperty('20260510T233000', [
			{ name: 'TZID', value: 'Europe/Warsaw' },
		]);
		const result = floating.withMode({ allDay: true });
		expect(result.kind).toBe('date');
		expect(result.tzid).toBeUndefined();
		expect(result.toIcsValue()).toBe('20260510');
	});

	it('floating with TZID Y → timed without TZID keeps digits and drops TZID Y', () => {
		// Update keeps TZID Y by passing DTSTART's TZID as the target mode.
		const floating = valueFromProperty('20260510T233000', [
			{ name: 'TZID', value: 'Europe/Warsaw' },
		]);
		const result = floating.withMode({ allDay: false });
		expect(result.kind).toBe('floating');
		expect(result.tzid).toBeUndefined();
		expect(result.toIcsValue()).toBe('20260510T233000');
	});

	it('utc with a stray TZID → timed without TZID drops the TZID', () => {
		const utc = valueFromProperty('20260510T233000Z', [{ name: 'TZID', value: 'Europe/Warsaw' }]);
		const result = utc.withMode({ allDay: false });
		expect(result.kind).toBe('utc');
		expect(result.tzid).toBeUndefined();
		expect(result.toIcsValue()).toBe('20260510T233000Z');
	});

	it('date with a stray TZID → all-day drops the TZID', () => {
		const date = valueFromProperty('20260510', [
			{ name: 'TZID', value: 'Europe/Warsaw' },
			{ name: 'VALUE', value: 'DATE' },
		]);
		const result = date.withMode({ allDay: true });
		expect(result.kind).toBe('date');
		expect(result.tzid).toBeUndefined();
		expect(result.toIcsValue()).toBe('20260510');
	});

	it('floating with TZID Y → timed in TZID X keeps digits and rebinds TZID', () => {
		const floating = valueFromProperty('20260510T233000', [
			{ name: 'TZID', value: 'Europe/Warsaw' },
		]);
		const result = floating.withMode({ allDay: false, tzid: 'Europe/Berlin' });
		expect(result.kind).toBe('floating');
		expect(result.tzid).toBe('Europe/Berlin');
		expect(result.toIcsValue()).toBe('20260510T233000');
	});

	it('date → timed is not reached and throws clearly', () => {
		const date = valueFromProperty('20260510', [{ name: 'VALUE', value: 'DATE' }]);
		expect(() => date.withMode({ allDay: false })).toThrow(/Cannot convert an all-day DATE/);
	});
});

describe('IcsDateValue.addDays', () => {
	const date = (digits: string) => valueFromProperty(digits, [{ name: 'VALUE', value: 'DATE' }]);

	it('adds across a month boundary', () => {
		expect(date('20260531').addDays(1).toIcsValue()).toBe('20260601');
	});

	it('adds across a year boundary', () => {
		expect(date('20261231').addDays(1).toIcsValue()).toBe('20270101');
	});

	it('handles leap day', () => {
		expect(date('20240228').addDays(1).toIcsValue()).toBe('20240229');
		expect(date('20240229').addDays(1).toIcsValue()).toBe('20240301');
		expect(date('20260301').addDays(-1).toIcsValue()).toBe('20260228');
	});

	it('rejects DATE-TIME values', () => {
		expect(() => valueFromProperty('20260510T090000Z').addDays(1)).toThrow(
			/addDays is only supported for DATE values/,
		);
	});
});

describe('IcsDateValue.equals', () => {
	it('matches on kind, TZID and digits', () => {
		const a = valueFromProperty('20260510T090000', [{ name: 'TZID', value: 'Europe/Warsaw' }]);
		const b = valueFromProperty('20260510T090000', [{ name: 'TZID', value: 'Europe/Warsaw' }]);
		expect(a.equals(b)).toBe(true);

		const otherTzid = valueFromProperty('20260510T090000', [
			{ name: 'TZID', value: 'Europe/Berlin' },
		]);
		expect(a.equals(otherTzid)).toBe(false);

		const laterDigits = valueFromProperty('20260510T093000', [
			{ name: 'TZID', value: 'Europe/Warsaw' },
		]);
		expect(a.equals(laterDigits)).toBe(false);

		const noTzid = valueFromProperty('20260510T090000');
		expect(a.equals(noTzid)).toBe(false);

		const utc = valueFromProperty('20260510T090000Z');
		expect(noTzid.equals(utc)).toBe(false);
	});

	it('distinguishes dates from date-times', () => {
		const date = valueFromProperty('20260510');
		const utc = valueFromProperty('20260510T090000Z');
		expect(date.equals(utc)).toBe(false);
	});
});

describe('IcsDateValue.isAfter', () => {
	it('compares same-kind values by digits', () => {
		expect(
			valueFromProperty('20260511T100000Z').isAfter(valueFromProperty('20260511T090000Z')),
		).toBe(true);
		expect(valueFromProperty('20260510').isAfter(valueFromProperty('20260511'))).toBe(false);
	});

	it('compares utc and floating by digits (legacy rule)', () => {
		const utc = valueFromProperty('20260511T100000Z');
		const floatingLater = valueFromProperty('20260511T110000');
		const floatingEarlier = valueFromProperty('20260511T090000');
		expect(floatingLater.isAfter(utc)).toBe(true);
		expect(floatingEarlier.isAfter(utc)).toBe(false);
		expect(valueFromProperty('20260511T100000').isAfter(utc)).toBe(false);
	});

	it('throws for date vs date-time', () => {
		const date = valueFromProperty('20260510');
		const dateTime = valueFromProperty('20260510T090000Z');
		expect(() => date.isAfter(dateTime)).toThrow(/Cannot compare an all-day DATE/);
		expect(() => dateTime.isAfter(date)).toThrow(/Cannot compare an all-day DATE/);
	});
});

describe('IcsDateValue.wallClockAsUtcMs', () => {
	it('treats date digits as UTC midnight', () => {
		expect(valueFromProperty('20260510').wallClockAsUtcMs()).toBe(
			Date.UTC(2026, 4, 10, 0, 0, 0, 0),
		);
	});

	it('treats floating and TZID wall-clock digits as if UTC', () => {
		expect(
			valueFromProperty('20260510T110000', [
				{ name: 'TZID', value: 'Europe/Warsaw' },
			]).wallClockAsUtcMs(),
		).toBe(Date.UTC(2026, 4, 10, 11, 0, 0, 0));
		expect(valueFromProperty('20260510T090000Z').wallClockAsUtcMs()).toBe(
			Date.UTC(2026, 4, 10, 9, 0, 0, 0),
		);
	});
});

describe('IcsDuration', () => {
	it('parses and formats weeks', () => {
		const duration = IcsDuration.parse('P1W');
		expect(duration.toIcsValue()).toBe('P1W');
		expect(duration.isWholeDays()).toBe(true);
		expect(duration.isPositive()).toBe(true);
	});

	it('parses and formats days and time-of-day parts', () => {
		expect(IcsDuration.parse('P1DT2H3M4S').toIcsValue()).toBe('P1DT2H3M4S');
		expect(IcsDuration.parse('PT1H').toIcsValue()).toBe('PT1H');
		expect(IcsDuration.parse('+P2D').toIcsValue()).toBe('P2D');
		expect(IcsDuration.parse('-PT15M').toIcsValue()).toBe('-PT15M');
	});

	it('distinguishes whole-day from time-of-day durations', () => {
		expect(IcsDuration.parse('P2D').isWholeDays()).toBe(true);
		expect(IcsDuration.parse('PT24H').isWholeDays()).toBe(false);
		expect(IcsDuration.parse('PT1H').isWholeDays()).toBe(false);
	});

	it('treats zero and negative durations as non-positive', () => {
		expect(IcsDuration.parse('PT0S').isPositive()).toBe(false);
		expect(IcsDuration.parse('P0D').isPositive()).toBe(false);
		expect(IcsDuration.parse('-PT15M').isPositive()).toBe(false);
	});

	it('rejects malformed duration values', () => {
		expect(() => IcsDuration.parse('1D')).toThrow(/Invalid DURATION/);
		expect(() => IcsDuration.parse('P')).toThrow(/Invalid DURATION/);
		expect(() => IcsDuration.parse('P1DT')).toThrow(/Invalid DURATION/);
	});

	it('adds days and weeks to DATE values', () => {
		const date = valueFromProperty('20260511', [{ name: 'VALUE', value: 'DATE' }]);
		expect(IcsDuration.parse('P2D').addTo(date).toIcsValue()).toBe('20260513');
		expect(IcsDuration.parse('P1W').addTo(date).toIcsValue()).toBe('20260518');
		expect(IcsDuration.parse('-P1D').addTo(date).toIcsValue()).toBe('20260510');
	});

	it('rounds a DATE up when duration has time-of-day parts', () => {
		const date = valueFromProperty('20260511', [{ name: 'VALUE', value: 'DATE' }]);
		expect(IcsDuration.parse('PT1H').addTo(date).toIcsValue()).toBe('20260512');
		expect(IcsDuration.parse('P1DT2H').addTo(date).toIcsValue()).toBe('20260513');
	});

	it('rounds time-of-day parts of 24 hours and more by whole days', () => {
		const date = valueFromProperty('20260511', [{ name: 'VALUE', value: 'DATE' }]);
		expect(IcsDuration.parse('PT24H').addTo(date).toIcsValue()).toBe('20260512');
		expect(IcsDuration.parse('PT24H1S').addTo(date).toIcsValue()).toBe('20260513');
		expect(IcsDuration.parse('PT25H').addTo(date).toIcsValue()).toBe('20260513');
	});

	it('counts minutes and seconds as a positive time-of-day duration', () => {
		for (const value of ['PT30M', 'PT30S']) {
			expect(IcsDuration.parse(value).isPositive()).toBe(true);
			expect(IcsDuration.parse(value).isWholeDays()).toBe(false);
		}
		expect(IcsDuration.parse('P1DT2H').isWholeDays()).toBe(false);
	});

	it('reads multi-digit counts and rejects text around the duration', () => {
		expect(IcsDuration.parse('P10D').days).toBe(10);
		for (const value of ['XPT1H', 'PT1HX', 'P1W2D', '']) {
			expect(() => IcsDuration.parse(value)).toThrow(/Invalid DURATION/);
		}
	});

	it('rejects a DATE result outside four-digit years', () => {
		const date = valueFromProperty('20260511', [{ name: 'VALUE', value: 'DATE' }]);
		for (const value of ['P3000000D', 'PT160000000H', `PT${'9'.repeat(20)}H`, '-P800000D']) {
			expect(() => IcsDuration.parse(value).addTo(date)).toThrow(/out of range/);
		}
	});

	it('adds days and time parts to floating/TZID wall-clock digits', () => {
		const floating = valueFromProperty('20260511T100000');
		expect(IcsDuration.parse('PT1H30M').addTo(floating).toIcsValue()).toBe('20260511T113000');
		expect(IcsDuration.parse('P1D').addTo(floating).toIcsValue()).toBe('20260512T100000');

		const tzid = valueFromProperty('20260511T230000', [{ name: 'TZID', value: 'Europe/Warsaw' }]);
		const shiftedTzid = IcsDuration.parse('PT2H').addTo(tzid);
		expect(shiftedTzid.tzid).toBe('Europe/Warsaw');
		expect(shiftedTzid.toIcsValue()).toBe('20260512T010000');
	});

	it('adds and subtracts time on UTC values preserving Z', () => {
		const utc = valueFromProperty('20260511T230000Z');
		expect(IcsDuration.parse('PT2H').addTo(utc).toIcsValue()).toBe('20260512T010000Z');
		expect(IcsDuration.parse('-PT2H').addTo(utc).toIcsValue()).toBe('20260511T210000Z');
	});
});

describe('resolveEventRange', () => {
	const date = (digits: string) => valueFromProperty(digits, [{ name: 'VALUE', value: 'DATE' }]);

	it('bumps an all-day End on the same date as Start to Start + 1 day', () => {
		const start = date('20260511');
		const result = resolveEventRange(start, date('20260511'));
		expect(result.start.toIcsValue()).toBe('20260511');
		expect(result.end.toIcsValue()).toBe('20260512');
	});

	it('keeps a valid all-day range unchanged', () => {
		const result = resolveEventRange(date('20260511'), date('20260513'));
		expect(result.end.toIcsValue()).toBe('20260513');
	});

	it('allows End after Start for timed values', () => {
		const result = resolveEventRange(
			valueFromProperty('20260511T100000Z'),
			valueFromProperty('20260511T110000Z'),
		);
		expect(result.end.toIcsValue()).toBe('20260511T110000Z');
	});

	it('allows a mixed utc/floating pair when End digits are later than Start', () => {
		const result = resolveEventRange(
			valueFromProperty('20260511T100000Z'),
			valueFromProperty('20260511T110000'),
		);
		expect(result.start.toIcsValue()).toBe('20260511T100000Z');
		expect(result.end.toIcsValue()).toBe('20260511T110000');
	});

	it('rejects End before Start with the existing message', () => {
		expect(() => resolveEventRange(date('20260515'), date('20260510'))).toThrow(
			/End must be after Start/,
		);
		expect(() =>
			resolveEventRange(
				valueFromProperty('20260511T100000Z'),
				valueFromProperty('20260511T080000Z'),
			),
		).toThrow(/End must be after Start/);
	});

	it('rejects equal timed values', () => {
		expect(() =>
			resolveEventRange(
				valueFromProperty('20260511T100000Z'),
				valueFromProperty('20260511T100000Z'),
			),
		).toThrow(/End must be after Start/);
	});
});
