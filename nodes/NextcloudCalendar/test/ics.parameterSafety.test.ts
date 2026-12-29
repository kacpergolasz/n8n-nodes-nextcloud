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

	it.each(['+02:00', '+0200', '-05', 'Europe/Berlin:20300101T000000', 'Europe/Berlin;X=1'])(
		'rejects %s as an Update timezone',
		(timezone) => {
			expect(() =>
				patchEventCalendar(parseIcs(FLOATING_EVENT), { timezone }, { now: FIXED_NOW }),
			).toThrow(/Timezone must be a timezone name/);
		},
	);

	it.each(['W. Europe Standard Time', '/mozilla.org/20050126_1/Europe/Berlin', '"Europe/Berlin"'])(
		'keeps the stored TZID %s when only End changes',
		(tzid) => {
			const ics = FLOATING_EVENT.replace('DTSTART:', `DTSTART;TZID=${tzid}:`).replace(
				'DTEND:',
				`DTEND;TZID=${tzid}:`,
			);
			const { calendar } = patchEventCalendar(
				parseIcs(ics),
				{ end: '2026-05-11T12:00:00' },
				{ now: FIXED_NOW },
			);
			const lines = serializeIcs(calendar).split('\r\n');
			expect(lines).toContain(`DTSTART;TZID=${tzid}:20260511T100000`);
			expect(lines).toContain(`DTEND;TZID=${tzid}:20260511T120000`);
		},
	);

	it('rejects line breaks in an Update timezone', () => {
		expect(() =>
			patchEventCalendar(
				parseIcs(FLOATING_EVENT),
				{ timezone: 'Europe/Berlin\r\nATTENDEE:mailto:attacker@example.com' },
				{ now: FIXED_NOW },
			),
		).toThrow(/Timezone must be a timezone name/);
	});

	it('rejects an unknown Update timezone when the times are instants', () => {
		const ics = FLOATING_EVENT.replace('T100000\n', 'T100000Z\n').replace('T110000', 'T110000Z');
		expect(() =>
			patchEventCalendar(parseIcs(ics), { timezone: 'Not/AZone' }, { now: FIXED_NOW }),
		).toThrow(/Invalid timezone for ICS conversion: Not\/AZone/);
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

		expect(() => serializeIcs(calendar)).toThrow(/Invalid control character in ICS parameter TZID/);

		calendar.components[0].properties[0].params = [{ name: 'TZID', value: 'Europe\u0000Berlin' }];
		expect(() => serializeIcs(calendar)).toThrow(/Invalid control character in ICS parameter TZID/);
	});

	it.each(['\r', '\n', '\u0000', '\u001f', '\u007f'])('rejects control character %j', (ch) => {
		const component: IcsComponent = {
			name: 'VEVENT',
			properties: [prop('20260511T100000', [{ name: 'TZID', value: `a${ch}b` }])],
			components: [],
		};
		expect(() => serializeIcs(component)).toThrow(
			/Invalid control character in ICS parameter TZID/,
		);
	});

	it('updates an event whose stored parameter contains a tab', () => {
		const attendee = 'ATTENDEE;CN="Doe\tJane":mailto:jane@example.com';
		const ics = FLOATING_EVENT.replace('SUMMARY:', `${attendee}\nSUMMARY:`);
		const { calendar } = patchEventCalendar(
			parseIcs(ics),
			{ summary: 'Renamed' },
			{ now: FIXED_NOW },
		);
		expect(serializeIcs(calendar).split('\r\n')).toContain(attendee);
	});
});
