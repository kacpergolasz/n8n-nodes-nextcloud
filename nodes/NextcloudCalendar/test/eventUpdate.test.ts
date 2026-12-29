import type { IExecuteFunctions, INodeProperties, INodePropertyOptions } from 'n8n-workflow';

import { eventDescription } from '../resources/event';
import type { EventOperationContext } from '../resources/event/types';
import { eventUpdate } from '../resources/event/update';

const ALL_DAY_ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Example//EN
BEGIN:VEVENT
UID:allday-event@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Old Day
DTSTART;VALUE=DATE:20260511
DTEND;VALUE=DATE:20260512
END:VEVENT
END:VCALENDAR`;

const TIMED_ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Example//EN
BEGIN:VEVENT
UID:timed-event@example.com
DTSTAMP:20260101T100000Z
SUMMARY:Timed
DTSTART:20260511T100000Z
DTEND:20260511T110000Z
END:VEVENT
END:VCALENDAR`;

const OP_CONTEXT: EventOperationContext = {
	itemIndex: 0,
	credentials: {
		baseUrl: 'https://cloud.example.com',
		username: 'alice',
		credentialName: 'nextcloudApi',
		authentication: 'basicAuth',
		appPassword: 'secret',
	},
	calendarUrl: 'https://cloud.example.com/remote.php/dav/calendars/alice/personal/',
	calendarId: 'personal',
	userId: 'alice',
};

type MockOptions = {
	ics: string;
	updateFields: unknown;
};

function createMockContext({ ics, updateFields }: MockOptions) {
	const putBodies: string[] = [];
	const httpRequestWithAuthentication = vi.fn(
		async (_credentialName: string, options: { method: string; body?: unknown }) => {
			if (options.method === 'GET') {
				return ics;
			}
			if (options.method === 'PUT') {
				putBodies.push(String(options.body));
				return '';
			}
			return '';
		},
	);

	const context = {
		getNodeParameter: vi.fn((name: string, _index?: number, defaultValue?: unknown) => {
			if (name === 'eventId') return 'event-id';
			if (name === 'updateFields') return updateFields;
			if (name === 'authentication') return 'basicAuth';
			return defaultValue ?? '';
		}),
		getNode: () => ({
			name: 'Nextcloud Calendar',
			type: 'nextcloudCalendar',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		helpers: { httpRequestWithAuthentication },
	} as unknown as IExecuteFunctions;

	return { context, httpRequestWithAuthentication, putBodies };
}

function allDayProperty(): INodeProperties {
	const updateFields = eventDescription.find((property) => property.name === 'updateFields');
	const allDay = (updateFields?.options as INodeProperties[] | undefined)?.find(
		(option) => option.name === 'allDay',
	);
	if (!allDay) throw new Error('Update Fields has no allDay option');
	return allDay;
}

describe('eventUpdate Update Fields allDay', () => {
	it('changes only the summary when All Day is added and left at the default the UI declares', async () => {
		const { context, putBodies } = createMockContext({
			ics: ALL_DAY_ICS,
			updateFields: { allDay: allDayProperty().default, summary: 'New' },
		});

		await eventUpdate(context, OP_CONTEXT);

		expect(putBodies).toHaveLength(1);
		expect(putBodies[0]).toMatch(/SUMMARY:New/);
		expect(putBodies[0]).toMatch(/DTSTART;VALUE=DATE:20260511/);
		expect(putBodies[0]).toMatch(/DTEND;VALUE=DATE:20260512/);
	});

	it('writes the date mode each option the UI offers stands for', async () => {
		const dtstartByLabel: Record<string, string | undefined> = {};
		for (const option of allDayProperty().options as INodePropertyOptions[]) {
			const { context, putBodies } = createMockContext({
				ics: TIMED_ICS,
				updateFields: { allDay: option.value, summary: 'New' },
			});
			await eventUpdate(context, OP_CONTEXT);
			dtstartByLabel[option.name] = putBodies[0].match(/^DTSTART.*$/m)?.[0].trim();
		}

		expect(dtstartByLabel).toEqual({
			'Keep Current': 'DTSTART:20260511T100000Z',
			'All Day': 'DTSTART;VALUE=DATE:20260511',
			Timed: 'DTSTART:20260511T100000Z',
		});
	});

	it('keeps all-day dates when All Day is added at its keep default with a summary change', async () => {
		const { context, putBodies } = createMockContext({
			ics: ALL_DAY_ICS,
			updateFields: { allDay: 'keep', summary: 'New' },
		});

		const item = await eventUpdate(context, OP_CONTEXT);

		expect(item.json.updated).toBe(true);
		expect(putBodies).toHaveLength(1);
		expect(putBodies[0]).toMatch(/SUMMARY:New/);
		expect(putBodies[0]).toMatch(/DTSTART;VALUE=DATE:20260511/);
		expect(putBodies[0]).toMatch(/DTEND;VALUE=DATE:20260512/);
	});

	it('rejects keep alone as no field selected and makes no HTTP call', async () => {
		const { context, httpRequestWithAuthentication } = createMockContext({
			ics: ALL_DAY_ICS,
			updateFields: { allDay: 'keep' },
		});

		await expect(eventUpdate(context, OP_CONTEXT)).rejects.toThrow(/Select at least one field/);
		expect(httpRequestWithAuthentication).not.toHaveBeenCalled();
	});

	it('rejects timed on an all-day event without Start and End', async () => {
		const { context, httpRequestWithAuthentication } = createMockContext({
			ics: ALL_DAY_ICS,
			updateFields: { allDay: 'timed', summary: 'x' },
		});

		await expect(eventUpdate(context, OP_CONTEXT)).rejects.toThrow(
			/Cannot turn off All Day without Start and End/,
		);
		expect(httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
	});

	it('switches an all-day event to timed when Timed comes with Start and End', async () => {
		const { context, putBodies } = createMockContext({
			ics: ALL_DAY_ICS,
			updateFields: {
				allDay: 'timed',
				start: '2026-05-11T10:00:00.000Z',
				end: '2026-05-11T11:00:00.000Z',
			},
		});

		const item = await eventUpdate(context, OP_CONTEXT);

		expect(item.json.updated).toBe(true);
		expect(putBodies).toHaveLength(1);
		expect(putBodies[0]).toMatch(/DTSTART:20260511T100000Z/);
		expect(putBodies[0]).toMatch(/DTEND:20260511T110000Z/);
		expect(putBodies[0]).not.toMatch(/VALUE=DATE/);
	});

	it('keeps the legacy false boolean meaning on an all-day event', async () => {
		const { context, httpRequestWithAuthentication } = createMockContext({
			ics: ALL_DAY_ICS,
			updateFields: { allDay: false, summary: 'x' },
		});

		await expect(eventUpdate(context, OP_CONTEXT)).rejects.toThrow(
			/Cannot turn off All Day without Start and End/,
		);
		expect(httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
	});

	it('keeps the legacy true boolean meaning on a timed event', async () => {
		const { context, putBodies } = createMockContext({
			ics: TIMED_ICS,
			updateFields: { allDay: true },
		});

		await eventUpdate(context, OP_CONTEXT);

		expect(putBodies).toHaveLength(1);
		expect(putBodies[0]).toMatch(/DTSTART;VALUE=DATE:20260511/);
		expect(putBodies[0]).toMatch(/DTEND;VALUE=DATE:20260512/);
	});

	it.each(['true', '1', 1])(
		'keeps the old true meaning of the expression value %j',
		async (allDay) => {
			const { context, putBodies } = createMockContext({
				ics: TIMED_ICS,
				updateFields: { allDay },
			});

			await eventUpdate(context, OP_CONTEXT);

			expect(putBodies).toHaveLength(1);
			expect(putBodies[0]).toMatch(/DTSTART;VALUE=DATE:20260511/);
		},
	);

	it.each(['false', '0', 0])(
		'keeps the old false meaning of the expression value %j',
		async (allDay) => {
			const { context, putBodies } = createMockContext({
				ics: ALL_DAY_ICS,
				updateFields: {
					allDay,
					start: '2026-05-11T10:00:00.000Z',
					end: '2026-05-11T11:00:00.000Z',
				},
			});

			await eventUpdate(context, OP_CONTEXT);

			expect(putBodies).toHaveLength(1);
			expect(putBodies[0]).toMatch(/DTSTART:20260511T100000Z/);
		},
	);

	it('switches a timed event to all-day with the explicit allDay value', async () => {
		const { context, putBodies } = createMockContext({
			ics: TIMED_ICS,
			updateFields: { allDay: 'allDay' },
		});

		await eventUpdate(context, OP_CONTEXT);

		expect(putBodies).toHaveLength(1);
		expect(putBodies[0]).toMatch(/DTSTART;VALUE=DATE:20260511/);
		expect(putBodies[0]).toMatch(/DTEND;VALUE=DATE:20260512/);
	});

	it.each(['yes', '', null, 2])(
		'rejects the unknown All Day value %j with an error naming the allowed values',
		async (allDay) => {
			const { context, httpRequestWithAuthentication } = createMockContext({
				ics: ALL_DAY_ICS,
				updateFields: { allDay },
			});

			await expect(eventUpdate(context, OP_CONTEXT)).rejects.toThrow(
				/All Day must be one of keep .*allDay.*timed/,
			);
			expect(httpRequestWithAuthentication).not.toHaveBeenCalled();
		},
	);
});

describe('eventUpdate Update Fields timezone', () => {
	const FLOATING = { start: '2026-05-11T10:00:00', end: '2026-05-11T11:00:00' };

	it.each([
		['line break', 'Europe/Warsaw:20260511T100000\r\nATTENDEE:mailto:x@evil.example\r\nX-A'],
		['bare LF', 'Europe/Warsaw\nURL:https://evil.example'],
		['bare CR', 'Europe/Warsaw\rURL'],
		['extra parameter', 'Europe/Warsaw;X-A=1'],
		['value delimiter', 'Europe/Warsaw:20300101T000000'],
		['quote', '"Europe/Warsaw'],
	])('rejects a timezone that would add ICS content (%s) and does not PUT', async (_, timezone) => {
		const { context, putBodies } = createMockContext({
			ics: TIMED_ICS,
			updateFields: { ...FLOATING, timezone },
		});

		await expect(eventUpdate(context, OP_CONTEXT)).rejects.toThrow(/Timezone must be/);
		expect(putBodies).toHaveLength(0);
	});

	it.each(['Europe/Warsaw', 'Etc/GMT+5', 'W. Europe Standard Time'])(
		'still writes the timezone %s',
		async (timezone) => {
			const { context, putBodies } = createMockContext({
				ics: TIMED_ICS,
				updateFields: { ...FLOATING, timezone },
			});

			await eventUpdate(context, OP_CONTEXT);

			expect(putBodies).toHaveLength(1);
			expect(putBodies[0]).toContain(`DTSTART;TZID=${timezone}:20260511T100000`);
		},
	);
});
