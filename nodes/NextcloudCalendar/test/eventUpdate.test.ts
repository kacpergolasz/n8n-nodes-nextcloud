import type { IExecuteFunctions } from 'n8n-workflow';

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

describe('eventUpdate Update Fields allDay', () => {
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

	it('rejects an unknown All Day value with an error naming the allowed values', async () => {
		const { context, httpRequestWithAuthentication } = createMockContext({
			ics: ALL_DAY_ICS,
			updateFields: { allDay: 'yes' },
		});

		await expect(eventUpdate(context, OP_CONTEXT)).rejects.toThrow(
			/All Day must be one of keep .*allDay.*timed/,
		);
		expect(httpRequestWithAuthentication).not.toHaveBeenCalled();
	});
});
