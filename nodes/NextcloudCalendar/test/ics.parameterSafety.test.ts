import type { IcsComponent, IcsProperty } from '../ics';
import { IcsDateValue, parseIcs, patchEventCalendar, serializeIcs } from '../ics';

const FIXED_NOW = new Date('2026-08-01T12:00:00.000Z');

const FLOATING_EVENT = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:floating@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Floating event
DTSTART:20260511T100000
DTEND:20260511T110000
END:VEVENT
END:VCALENDAR`;

function prop(value: string, params: IcsProperty['params'] = []): IcsProperty {
	return { name: 'DTSTART', params, value };
}

describe('ICS timezone validation', () => {
	it('rejects an unknown timezone when an instant must be converted', () => {
		expect(() =>
			IcsDateValue.fromInput('2026-05-11T10:00:00Z', { allDay: false, tzid: 'Not/AZone' }),
		).toThrow(/Invalid timezone for ICS conversion: Not\/AZone/);
		const utc = IcsDateValue.fromProperty(prop('20260511T100000Z'))!;
		expect(() => utc.withMode({ allDay: false, tzid: 'Not/AZone' })).toThrow(
			/Invalid timezone for ICS conversion: Not\/AZone/,
		);
	});

	it('rejects line breaks in an Update timezone', () => {
		expect(() =>
			patchEventCalendar(
				parseIcs(FLOATING_EVENT),
				{ timezone: 'Europe/Berlin\r\nATTENDEE:mailto:attacker@example.com' },
				{ now: FIXED_NOW },
			),
		).toThrow(/Timezone must be a timezone name/);
	});
});

describe('serializeIcs parameter safety', () => {
	it('rejects CR/LF and other control characters in parameter values', () => {
		const calendar: IcsComponent = {
			name: 'VCALENDAR',
			properties: [],
			components: [
				{
					name: 'VEVENT',
					properties: [
						{
							name: 'DTSTART',
							params: [
								{
									name: 'TZID',
									value: 'Europe/Berlin\r\nATTENDEE:mailto:attacker@example.com',
								},
							],
							value: '20260511T100000',
						},
					],
					components: [],
				},
			],
		};

		expect(() => serializeIcs(calendar)).toThrow(
			/Invalid control character in ICS parameter TZID/,
		);

		calendar.components[0].properties[0].params = [{ name: 'TZID', value: 'Europe\u0000Berlin' }];
		expect(() => serializeIcs(calendar)).toThrow(
			/Invalid control character in ICS parameter TZID/,
		);
	});
});
