import { loadReply, runExecute, runListSearch } from '../../shared/test/executeHarness';
import { getCalendars } from '../listSearch/getCalendars';
import { NextcloudCalendar } from '../NextcloudCalendar.node';

const BASE = 'https://cloud.example.com';
const CALENDAR_HOME_PATH = '/remote.php/dav/calendars/admin/';
const CALENDAR_HOME = `${BASE}${CALENDAR_HOME_PATH}`;
const CALENDAR_DAV_HEADERS = {
	Depth: '1',
	'Content-Type': 'application/xml; charset=utf-8',
	Accept: 'application/xml',
};
const CALENDAR_PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:">
	<d:prop>
		<d:displayname />
	</d:prop>
</d:propfind>`;
const CALENDAR_EVENTS_PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
	<d:prop>
		<d:getetag />
		<cal:calendar-data />
	</d:prop>
</d:propfind>`;
const calendarReportBody = (start: string, end: string) => `<?xml version="1.0" encoding="utf-8" ?>
<cal:calendar-query xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
	<d:prop>
		<d:getetag />
		<cal:calendar-data />
	</d:prop>
	<cal:filter>
		<cal:comp-filter name="VCALENDAR">
			<cal:comp-filter name="VEVENT">
				<cal:time-range start="${start}" end="${end}" />
			</cal:comp-filter>
		</cal:comp-filter>
	</cal:filter>
</cal:calendar-query>`;
const EVENT_ID = 'n8n-suite-tzid';
const OTHER_EVENT_ID = 'second-event';
const FIXED_NOW = Date.parse('2030-07-20T12:34:56.000Z');
const FIXED_DTSTAMP = '20300720T123456Z';

const DESCRIPTION =
	'Welcome to Nextcloud Calendar!\n\nThis is a sample event - explore the flexibility of planning with Nextcloud Calendar by making any edits you want!\n\nWith Nextcloud Calendar, you can:\n- Create, edit, and manage events effortlessly.\n- Create multiple calendars and share them with teammates, friends, or family.\n- Check availability and display your busy times to others.\n- Seamlessly integrate with apps and devices via CalDAV.\n- Customize your experience: schedule recurring events, adjust notifications and other settings.';

interface RecordedRequest {
	credentialName: string;
	method: string;
	url: string;
	headers?: Record<string, unknown>;
	body?: unknown;
}

function locator(value: string) {
	return { mode: 'id', value };
}

function calendarUrl(calendar: string): string {
	return `${BASE}${CALENDAR_HOME_PATH}${calendar}/`;
}

function eventUrl(calendar: string, eventId: string): string {
	return `${calendarUrl(calendar)}${eventId}.ics`;
}

function webUrl(calendar: string, eventId: string): string {
	const davPath = `${CALENDAR_HOME_PATH}${calendar}/${eventId}.ics`;
	const objectId = Buffer.from(davPath, 'utf8').toString('base64');
	return `${BASE}/apps/calendar/edit/${objectId}`;
}

function expectRequest(
	request: RecordedRequest,
	expected: {
		method: string;
		url: string;
		headers?: Record<string, unknown>;
		body?: unknown;
	},
) {
	expect(request.credentialName).toBe('nextcloudApi');
	expect(request.method).toBe(expected.method);
	expect(request.url).toBe(expected.url);
	expect(request.headers).toEqual(expected.headers ?? {});
	if (expected.body === undefined) {
		expect(request.body).toBeUndefined();
	} else {
		expect(request.body).toEqual(expected.body);
	}
}

function ics(...lines: string[]): string {
	return lines.join('\r\n');
}

function recordedCalendars(xml: string): Array<{ name: string; value: string }> {
	const calendars: Array<{ name: string; value: string }> = [];
	for (const block of xml.split(/<[^>]*:?response>/i).slice(1)) {
		const href = block.match(/<[^>]*:?href[^>]*>([\s\S]*?)<\/[^>]*:?href>/i)?.[1]?.trim();
		const displayName = block
			.match(/<[^>]*:?displayname[^>]*>([^<]+)<\/[^>]*:?displayname>/i)?.[1]
			?.trim();
		if (!href || !href.endsWith('/')) continue;
		const marker = '/remote.php/dav/calendars/';
		const tail = href.slice(href.indexOf(marker) + marker.length).replace(/\/+$/, '');
		if (tail.split('/').filter(Boolean).length < 2) continue;
		calendars.push({ name: displayName ?? decodeURIComponent(href), value: href });
	}
	return calendars;
}

function recordedEventIds(xml: string): string[] {
	const ids: string[] = [];
	for (const match of xml.matchAll(/<[^>]*:?href[^>]*>([^<]+\.ics)<\/[^>]*:?href>/gi)) {
		const fileName = match[1].trim().split('/').pop() ?? '';
		ids.push(decodeURIComponent(fileName.replace(/\.ics$/i, '')));
	}
	return ids;
}

/** The welcome event is listed first and its times are UTC; they change with every recording. */
function recordedWelcomeTime(xml: string, property: 'DTSTAMP' | 'DTSTART' | 'DTEND'): string {
	const raw = xml.match(
		new RegExp(`${property}:(\\d{4})(\\d{2})(\\d{2})T(\\d{2})(\\d{2})(\\d{2})Z`),
	);
	if (!raw) throw new Error(`Fixture has no UTC ${property}`);
	return `${raw[1]}-${raw[2]}-${raw[3]}T${raw[4]}:${raw[5]}:${raw[6]}Z`;
}

const calendarsListXml = loadReply('calendar', 'calendars.list') as string;
const eventGetIcs = loadReply('calendar', 'event.get') as string;
const eventsListXml = loadReply('calendar', 'events.list') as string;
const eventsReportXml = loadReply('calendar', 'events.report') as string;
const eventCreateReply = loadReply('calendar', 'event.create') as unknown;
const eventUpdateReply = loadReply('calendar', 'event.update') as unknown;
const eventDeleteReply = loadReply('calendar', 'event.delete') as unknown;

const [welcomeId, tzidId] = recordedEventIds(eventsListXml);
if (!welcomeId || !tzidId) throw new Error('Calendar list fixture must hold two events');
const welcomeDtstamp = recordedWelcomeTime(eventsListXml, 'DTSTAMP');
const welcomeStart = recordedWelcomeTime(eventsListXml, 'DTSTART');
const welcomeEnd = recordedWelcomeTime(eventsListXml, 'DTEND');

function shiftedIso(iso: string, seconds: number): string {
	return new Date(Date.parse(iso) + seconds * 1000).toISOString().replace('.000Z', 'Z');
}

/** `2027-01-06T10:00:00Z` → `20270106T100000Z`, as CalDAV `time-range` wants it. */
function calDavStamp(iso: string): string {
	return iso.replace(/[-:]/g, '');
}

function expectedWelcomeOutput(calendarId: string, itemIndex: number) {
	return {
		json: {
			eventId: welcomeId,
			calendarId,
			userId: 'admin',
			webUrl: webUrl(calendarId, welcomeId),
			date_start: welcomeStart,
			date_end: welcomeEnd,
			dtstamp: welcomeDtstamp,
			summary: 'Example event - open me!',
			description: DESCRIPTION,
		},
		pairedItem: { item: itemIndex },
	};
}

function expectedTzidOutput(calendarId: string, itemIndex: number) {
	return {
		json: {
			eventId: tzidId,
			calendarId,
			userId: 'admin',
			webUrl: webUrl(calendarId, tzidId),
			date_start: '2030-07-15T10:00:00',
			start_tzid: 'Europe/Warsaw',
			date_end: '2030-07-15T11:00:00',
			end_tzid: 'Europe/Warsaw',
			dtstamp: '2030-07-01T12:00:00Z',
			summary: 'E2E TZID event',
		},
		pairedItem: { item: itemIndex },
	};
}

/** More events than the recorded two: one a day from 1 August 2030, ids `day-1` onwards. */
function dailyEventsXml(count: number): string {
	const responses = Array.from({ length: count }, (_, index) => {
		const day = String(index + 1).padStart(2, '0');
		return `<d:response><d:href>${CALENDAR_HOME_PATH}personal/day-${index + 1}.ics</d:href><d:propstat><d:prop><cal:calendar-data>BEGIN:VCALENDAR
BEGIN:VEVENT
DTSTART:203008${day}T100000Z
END:VEVENT
END:VCALENDAR
</cal:calendar-data></d:prop></d:propstat></d:response>`;
	});
	return `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">${responses.join('')}</d:multistatus>`;
}

function dayIds(from: number, to: number): string[] {
	return Array.from({ length: to - from + 1 }, (_, index) => `day-${from + index}`);
}

describe('NextcloudCalendar operations through execute', () => {
	const node = new NextcloudCalendar();

	afterEach(() => {
		vi.useRealTimers();
	});

	it('event create PUTs an ICS body with Content-Type and returns the fixed-clock event id', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(FIXED_NOW);
		const now = Date.now();
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'create',
						calendar: locator('personal'),
						summary: 'Planning Zero',
						start: '2030-08-01T09:00:00Z',
						end: '2030-08-01T10:00:00Z',
						description: 'First agenda',
						location: 'Room A',
					},
				},
				{
					params: {
						resource: 'event',
						operation: 'create',
						calendar: locator('work'),
						summary: 'Planning One',
						start: '2030-08-02T11:00:00Z',
						end: '2030-08-02T12:30:00Z',
					},
				},
			],
			replies: [eventCreateReply, eventCreateReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'PUT',
			url: eventUrl('personal', `${now}-0`),
			headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
			body: ics(
				'BEGIN:VCALENDAR',
				'VERSION:2.0',
				'PRODID:-//n8n//Nextcloud Calendar Node//EN',
				'BEGIN:VEVENT',
				`UID:${now}-Planning-Zero@n8n-nextcloud`,
				`DTSTAMP:${FIXED_DTSTAMP}`,
				'DTSTART:20300801T090000Z',
				'DTEND:20300801T100000Z',
				'SUMMARY:Planning Zero',
				'DESCRIPTION:First agenda',
				'LOCATION:Room A',
				'END:VEVENT',
				'END:VCALENDAR',
			),
		});
		expectRequest(requests[1], {
			method: 'PUT',
			url: eventUrl('work', `${now}-1`),
			headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
			body: ics(
				'BEGIN:VCALENDAR',
				'VERSION:2.0',
				'PRODID:-//n8n//Nextcloud Calendar Node//EN',
				'BEGIN:VEVENT',
				`UID:${now}-Planning-One@n8n-nextcloud`,
				`DTSTAMP:${FIXED_DTSTAMP}`,
				'DTSTART:20300802T110000Z',
				'DTEND:20300802T123000Z',
				'SUMMARY:Planning One',
				'END:VEVENT',
				'END:VCALENDAR',
			),
		});
		expect(output[0]).toEqual([
			{
				json: {
					eventId: `${now}-0`,
					calendarId: 'personal',
					userId: 'admin',
					webUrl: webUrl('personal', `${now}-0`),
					created: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					eventId: `${now}-1`,
					calendarId: 'work',
					userId: 'admin',
					webUrl: webUrl('work', `${now}-1`),
					created: true,
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('event get GETs the ICS with Accept and returns the parsed event', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'get',
						calendar: locator('personal'),
						eventId: EVENT_ID,
					},
				},
				{
					params: {
						resource: 'event',
						operation: 'get',
						calendar: locator('work'),
						eventId: OTHER_EVENT_ID,
					},
				},
			],
			replies: [eventGetIcs, eventGetIcs],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'GET',
			url: eventUrl('personal', EVENT_ID),
			headers: { Accept: 'text/calendar' },
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: eventUrl('work', OTHER_EVENT_ID),
			headers: { Accept: 'text/calendar' },
		});
		expect(output[0]).toEqual([
			{
				json: {
					eventId: EVENT_ID,
					calendarId: 'personal',
					userId: 'admin',
					webUrl: webUrl('personal', EVENT_ID),
					date_start: '2030-07-15T10:00:00',
					start_tzid: 'Europe/Warsaw',
					date_end: '2030-07-15T11:00:00',
					end_tzid: 'Europe/Warsaw',
					dtstamp: '2030-07-01T12:00:00Z',
					summary: 'E2E TZID event',
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					eventId: OTHER_EVENT_ID,
					calendarId: 'work',
					userId: 'admin',
					webUrl: webUrl('work', OTHER_EVENT_ID),
					date_start: '2030-07-15T10:00:00',
					start_tzid: 'Europe/Warsaw',
					date_end: '2030-07-15T11:00:00',
					end_tzid: 'Europe/Warsaw',
					dtstamp: '2030-07-01T12:00:00Z',
					summary: 'E2E TZID event',
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('event get many sends PROPFIND without filters and REPORT with a time-range', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'getAll',
						calendar: locator('personal'),
						returnAll: true,
						after: '',
						before: '',
					},
				},
				{
					params: {
						resource: 'event',
						operation: 'getAll',
						calendar: locator('work'),
						returnAll: true,
						after: '1970-01-01T00:00:00Z',
						before: '2030-12-31T23:59:59Z',
					},
				},
			],
			replies: [eventsListXml, eventsReportXml],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'PROPFIND',
			url: calendarUrl('personal'),
			headers: CALENDAR_DAV_HEADERS,
			body: CALENDAR_EVENTS_PROPFIND_BODY,
		});
		expectRequest(requests[1], {
			method: 'REPORT',
			url: calendarUrl('work'),
			headers: CALENDAR_DAV_HEADERS,
			body: calendarReportBody('19700101T000000Z', '20310101T000000Z'),
		});
		expect(output[0]).toEqual([
			expectedWelcomeOutput('personal', 0),
			expectedTzidOutput('personal', 0),
			expectedTzidOutput('work', 1),
		]);
	});

	it('event get many keeps only events starting inside After/Before and applies Limit', async () => {
		const getMany = (calendar: string, filters: Record<string, unknown>) => ({
			params: {
				resource: 'event',
				operation: 'getAll',
				calendar: locator(calendar),
				returnAll: true,
				after: '',
				before: '',
				...filters,
			},
		});
		const dayBefore = shiftedIso(welcomeStart, -86_400);
		const secondAfter = shiftedIso(welcomeStart, 1);
		const secondBefore = shiftedIso(welcomeStart, -1);
		const dayAfter = shiftedIso(welcomeStart, 86_400);

		// The fake server ignores time-range, so the node's own DTSTART filter decides the output.
		const { output, requests } = await runExecute(node, {
			items: [
				getMany('personal', { after: welcomeStart, before: welcomeStart }),
				getMany('work', { after: secondAfter, before: dayAfter }),
				getMany('team', { after: dayBefore, before: secondBefore }),
				getMany('family', { returnAll: false, limit: 1 }),
			],
			replies: [eventsListXml, eventsListXml, eventsListXml, eventsListXml],
		});

		const reports: Array<[string, string, string]> = [
			// The end of time-range is exclusive, so it is one second past Before.
			['personal', welcomeStart, secondAfter],
			['work', secondAfter, shiftedIso(dayAfter, 1)],
			['team', dayBefore, welcomeStart],
		];
		expect(requests).toHaveLength(4);
		reports.forEach(([calendar, start, end], index) => {
			expectRequest(requests[index], {
				method: 'REPORT',
				url: calendarUrl(calendar),
				headers: CALENDAR_DAV_HEADERS,
				body: calendarReportBody(calDavStamp(start), calDavStamp(end)),
			});
		});
		expectRequest(requests[3], {
			method: 'PROPFIND',
			url: calendarUrl('family'),
			headers: CALENDAR_DAV_HEADERS,
			body: CALENDAR_EVENTS_PROPFIND_BODY,
		});
		expect(output[0]).toEqual([
			expectedWelcomeOutput('personal', 0),
			expectedWelcomeOutput('family', 3),
		]);
	});

	it('event update GETs then PUTs the patched ICS for keep and timed modes', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(FIXED_NOW);
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'update',
						calendar: locator('personal'),
						eventId: EVENT_ID,
						updateFields: { allDay: 'keep', summary: 'Renamed event' },
					},
				},
				{
					params: {
						resource: 'event',
						operation: 'update',
						calendar: locator('work'),
						eventId: OTHER_EVENT_ID,
						updateFields: {
							allDay: 'timed',
							start: '2030-07-20T10:00:00Z',
							end: '2030-07-20T11:00:00Z',
						},
					},
				},
			],
			replies: [eventGetIcs, eventUpdateReply, eventGetIcs, eventUpdateReply],
		});

		expect(requests).toHaveLength(4);
		expectRequest(requests[0], {
			method: 'GET',
			url: eventUrl('personal', EVENT_ID),
			headers: { Accept: 'text/calendar' },
		});
		expectRequest(requests[1], {
			method: 'PUT',
			url: eventUrl('personal', EVENT_ID),
			headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
			body: ics(
				'BEGIN:VCALENDAR',
				'VERSION:2.0',
				'PRODID:-//Nextcloud//Calendar//EN',
				'BEGIN:VTIMEZONE',
				'TZID:Europe/Warsaw',
				'BEGIN:DAYLIGHT',
				'TZOFFSETFROM:+0100',
				'TZOFFSETTO:+0200',
				'TZNAME:CEST',
				'DTSTART:19700329T020000',
				'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
				'END:DAYLIGHT',
				'BEGIN:STANDARD',
				'TZOFFSETFROM:+0200',
				'TZOFFSETTO:+0100',
				'TZNAME:CET',
				'DTSTART:19701025T030000',
				'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
				'END:STANDARD',
				'END:VTIMEZONE',
				'BEGIN:VEVENT',
				'UID:n8n-suite-tzid@example.com',
				'DTSTART;TZID=Europe/Warsaw:20300715T100000',
				'DTEND;TZID=Europe/Warsaw:20300715T110000',
				'SUMMARY:Renamed event',
				`DTSTAMP:${FIXED_DTSTAMP}`,
				'SEQUENCE:1',
				'END:VEVENT',
				'END:VCALENDAR',
			),
		});
		expectRequest(requests[2], {
			method: 'GET',
			url: eventUrl('work', OTHER_EVENT_ID),
			headers: { Accept: 'text/calendar' },
		});
		expectRequest(requests[3], {
			method: 'PUT',
			url: eventUrl('work', OTHER_EVENT_ID),
			headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
			body: ics(
				'BEGIN:VCALENDAR',
				'VERSION:2.0',
				'PRODID:-//Nextcloud//Calendar//EN',
				'BEGIN:VTIMEZONE',
				'TZID:Europe/Warsaw',
				'BEGIN:DAYLIGHT',
				'TZOFFSETFROM:+0100',
				'TZOFFSETTO:+0200',
				'TZNAME:CEST',
				'DTSTART:19700329T020000',
				'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
				'END:DAYLIGHT',
				'BEGIN:STANDARD',
				'TZOFFSETFROM:+0200',
				'TZOFFSETTO:+0100',
				'TZNAME:CET',
				'DTSTART:19701025T030000',
				'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
				'END:STANDARD',
				'END:VTIMEZONE',
				'BEGIN:VEVENT',
				'UID:n8n-suite-tzid@example.com',
				'SUMMARY:E2E TZID event',
				'DTSTART;TZID=Europe/Warsaw:20300720T120000',
				'DTEND;TZID=Europe/Warsaw:20300720T130000',
				`DTSTAMP:${FIXED_DTSTAMP}`,
				'SEQUENCE:1',
				'END:VEVENT',
				'END:VCALENDAR',
			),
		});
		expect(output[0]).toEqual([
			{
				json: {
					eventId: EVENT_ID,
					calendarId: 'personal',
					userId: 'admin',
					webUrl: webUrl('personal', EVENT_ID),
					updated: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					eventId: OTHER_EVENT_ID,
					calendarId: 'work',
					userId: 'admin',
					webUrl: webUrl('work', OTHER_EVENT_ID),
					updated: true,
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('event delete sends DELETE per item and returns the event identity', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'delete',
						calendar: locator('personal'),
						eventId: EVENT_ID,
					},
				},
				{
					params: {
						resource: 'event',
						operation: 'delete',
						calendar: locator('work'),
						eventId: OTHER_EVENT_ID,
					},
				},
			],
			replies: [eventDeleteReply, eventDeleteReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'DELETE',
			url: eventUrl('personal', EVENT_ID),
		});
		expectRequest(requests[1], {
			method: 'DELETE',
			url: eventUrl('work', OTHER_EVENT_ID),
		});
		expect(output[0]).toEqual([
			{
				json: { eventId: EVENT_ID, calendarId: 'personal', userId: 'admin', deleted: true },
				pairedItem: { item: 0 },
			},
			{
				json: {
					eventId: OTHER_EVENT_ID,
					calendarId: 'work',
					userId: 'admin',
					deleted: true,
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('event get many applies Return All, Limit after the filter, one-sided and Date bounds', async () => {
		const day = (dayOfMonth: number) => `2030-08-${String(dayOfMonth).padStart(2, '0')}T10:00:00Z`;
		const cases = [
			{ filters: { returnAll: true }, expected: dayIds(1, 12) },
			{ filters: { returnAll: false, limit: 3 }, expected: dayIds(1, 3) },
			{ filters: { returnAll: false, limit: 2, after: day(4) }, expected: dayIds(4, 5) },
			{ filters: { returnAll: true, after: day(11) }, expected: dayIds(11, 12) },
			{ filters: { returnAll: true, before: day(2) }, expected: dayIds(1, 2) },
			// n8n dateTime expressions can hand the node Date objects.
			{
				filters: { returnAll: true, after: new Date(day(5)), before: new Date(day(6)) },
				expected: dayIds(5, 6),
			},
		];

		const { output } = await runExecute(node, {
			items: cases.map(({ filters }) => ({
				params: {
					resource: 'event',
					operation: 'getAll',
					calendar: locator('personal'),
					...filters,
				},
			})),
			replies: cases.map(() => dailyEventsXml(12)),
		});

		cases.forEach(({ expected }, itemIndex) => {
			const ids = output[0]
				.filter((item) => (item.pairedItem as { item: number }).item === itemIndex)
				.map((item) => item.json.eventId);
			expect(ids).toEqual(expected);
		});
	});

	it('event update sends a changed description and location', async () => {
		const { requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'update',
						calendar: locator('personal'),
						eventId: EVENT_ID,
						updateFields: { description: 'New agenda', location: 'Room B' },
					},
				},
			],
			replies: [eventGetIcs, eventUpdateReply],
		});

		expect(requests[1].body).toContain('\r\nDESCRIPTION:New agenda\r\n');
		expect(requests[1].body).toContain('\r\nLOCATION:Room B\r\n');
	});

	it('event delete encodes the event id into a single path segment', async () => {
		const { requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'delete',
						calendar: locator('personal'),
						eventId: '../a b#c?d',
					},
				},
			],
			replies: [eventDeleteReply],
		});

		expect(requests[0].url).toBe(`${calendarUrl('personal')}..%2Fa%20b%23c%3Fd.ics`);
	});

	// TODO(#121): unskip when #121 is fixed — Get Many reads DTSTART from VTIMEZONE / wall time as UTC, dropping the TZID event and returning nothing.
	it.skip('event get many filters a TZID event by its real start instant (#121)', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'event',
						operation: 'getAll',
						calendar: locator('personal'),
						returnAll: true,
						after: '2030-07-15T07:00:00Z',
						before: '2030-07-15T09:00:00Z',
					},
				},
			],
			replies: [eventsReportXml],
		});

		expect(requests[0].method).toBe('REPORT');
		expect(output[0].map((item) => item.json.eventId)).toEqual(['n8n-suite-tzid']);
	});
});

function httpError(statusCode: number): Error {
	return Object.assign(new Error(`Request failed with status code ${statusCode}`), { statusCode });
}

const refusedOperations: Array<{ name: string; params: Record<string, unknown> }> = [
	{
		name: 'create',
		params: {
			resource: 'event',
			operation: 'create',
			calendar: locator('personal'),
			summary: 'Refused',
			start: '2030-08-01T09:00:00Z',
			end: '2030-08-01T10:00:00Z',
		},
	},
	{
		name: 'get',
		params: {
			resource: 'event',
			operation: 'get',
			calendar: locator('personal'),
			eventId: EVENT_ID,
		},
	},
	{
		name: 'get many',
		params: {
			resource: 'event',
			operation: 'getAll',
			calendar: locator('personal'),
			returnAll: true,
		},
	},
	{
		name: 'update',
		params: {
			resource: 'event',
			operation: 'update',
			calendar: locator('personal'),
			eventId: EVENT_ID,
			updateFields: { summary: 'Refused update' },
		},
	},
	{
		name: 'delete',
		params: {
			resource: 'event',
			operation: 'delete',
			calendar: locator('personal'),
			eventId: EVENT_ID,
		},
	},
];

describe('NextcloudCalendar refused operations through execute', () => {
	const node = new NextcloudCalendar();

	it.each(refusedOperations)('$name fails instead of reporting success', async (refused) => {
		const items = [{ params: refused.params }];

		await expect(runExecute(node, { items, replies: [httpError(403)] })).rejects.toMatchObject({
			name: 'NodeApiError',
			httpCode: '403',
		});

		const { output } = await runExecute(node, {
			items,
			replies: [httpError(403)],
			continueOnFail: true,
		});
		expect(output[0]).toEqual([
			{ json: { error: expect.any(String), statusCode: 403 }, pairedItem: { item: 0 } },
		]);
	});
	const deleteItem = (eventId: string) => ({
		params: { resource: 'event', operation: 'delete', calendar: locator('personal'), eventId },
	});

	it('update fails when the PUT is refused after a successful GET', async () => {
		const items = [
			{
				params: {
					resource: 'event',
					operation: 'update',
					calendar: locator('personal'),
					eventId: EVENT_ID,
					updateFields: { summary: 'Refused write' },
				},
			},
		];
		const replies = [eventGetIcs, httpError(412)];

		await expect(runExecute(node, { items, replies })).rejects.toMatchObject({
			name: 'NodeApiError',
			httpCode: '412',
		});

		const { output } = await runExecute(node, { items, replies, continueOnFail: true });
		expect(output[0]).toEqual([
			{ json: { error: expect.any(String), statusCode: 412 }, pairedItem: { item: 0 } },
		]);
	});

	it('continueOnFail keeps going after a refused item and pairs the error with it', async () => {
		const { output } = await runExecute(node, {
			items: [deleteItem('first'), deleteItem('refused'), deleteItem('last')],
			replies: [eventDeleteReply, httpError(403), eventDeleteReply],
			continueOnFail: true,
		});

		expect(output[0]).toMatchObject([
			{ json: { eventId: 'first', deleted: true }, pairedItem: { item: 0 } },
			{ json: { statusCode: 403 }, pairedItem: { item: 1 } },
			{ json: { eventId: 'last', deleted: true }, pairedItem: { item: 2 } },
		]);
	});

	it('a 404 is reported as Event not found', async () => {
		const { output } = await runExecute(node, {
			items: [deleteItem(EVENT_ID)],
			replies: [httpError(404)],
			continueOnFail: true,
		});

		expect(output[0][0].json).toEqual({ error: 'Event not found (404)', statusCode: 404 });
	});

	it('get fails on an empty reply', async () => {
		await expect(
			runExecute(node, {
				items: [
					{
						params: {
							resource: 'event',
							operation: 'get',
							calendar: locator('personal'),
							eventId: EVENT_ID,
						},
					},
				],
				replies: [''],
			}),
		).rejects.toThrow('ICS response');
	});

	it('keeps the app password out of a refused operation error', async () => {
		const { output } = await runExecute(node, {
			items: [deleteItem(EVENT_ID)],
			replies: [new Error('refused for admin:test-app-password')],
			continueOnFail: true,
		});

		expect(output[0][0].json.error).toContain('refused for');
		expect(output[0][0].json.error).not.toContain('test-app-password');
	});
});

describe('NextcloudCalendar picker through listSearch', () => {
	it('getCalendars PROPFINDs the calendar home and returns display names with href values', async () => {
		const { result, requests } = await runListSearch(getCalendars, {
			replies: [calendarsListXml],
			currentParams: {},
		});

		expect(requests).toHaveLength(1);
		expectRequest(requests[0], {
			method: 'PROPFIND',
			url: CALENDAR_HOME,
			headers: CALENDAR_DAV_HEADERS,
			body: CALENDAR_PROPFIND_BODY,
		});
		const expected = recordedCalendars(calendarsListXml);
		expect(expected.length).toBeGreaterThanOrEqual(2);
		expect(result).toEqual({ results: expected });
	});

	it('getCalendars narrows by the typed text, ignoring case and surrounding spaces', async () => {
		const { result } = await runListSearch(getCalendars, {
			replies: [calendarsListXml],
			currentParams: {},
			filter: '  DECK ',
		});

		const expected = recordedCalendars(calendarsListXml).filter((calendar) =>
			calendar.name.toLowerCase().includes('deck'),
		);
		expect(expected.length).toBeGreaterThanOrEqual(1);
		expect(result).toEqual({ results: expected });
	});

	it('getCalendars matches and shows a name the server sends XML-encoded', async () => {
		const reply = `<d:multistatus xmlns:d="DAV:"><d:response>
			<d:href>/remote.php/dav/calendars/admin/research/</d:href>
			<d:propstat><d:prop><d:displayname>R&amp;D &lt;Lab&gt;</d:displayname></d:prop></d:propstat>
		</d:response></d:multistatus>`;
		const { result } = await runListSearch(getCalendars, {
			replies: [reply],
			currentParams: {},
			filter: 'r&d <lab',
		});

		expect(result).toEqual({
			results: [{ name: 'R&D <Lab>', value: '/remote.php/dav/calendars/admin/research/' }],
		});
	});

	it('getCalendars returns no results when the typed text matches nothing', async () => {
		const { result } = await runListSearch(getCalendars, {
			replies: [calendarsListXml],
			currentParams: {},
			filter: 'no-such-calendar',
		});

		expect(result).toEqual({ results: [] });
	});

	it('getCalendars keeps every calendar when the filter is empty', async () => {
		const { result } = await runListSearch(getCalendars, {
			replies: [calendarsListXml],
			currentParams: {},
			filter: '   ',
		});

		expect(result).toEqual({ results: recordedCalendars(calendarsListXml) });
	});

	it('getCalendars rejects when the PROPFIND is refused', async () => {
		await expect(
			runListSearch(getCalendars, { replies: [httpError(403)], currentParams: {} }),
		).rejects.toMatchObject({ name: 'NodeApiError' });
	});
	it('getCalendars keeps the app password out of its error', async () => {
		const error: unknown = await runListSearch(getCalendars, {
			replies: [new Error('refused for admin:test-app-password')],
			currentParams: {},
		}).then(
			() => undefined,
			(rejection: unknown) => rejection,
		);

		const { message } = error as Error;
		expect(message).toContain('refused for');
		expect(message).not.toContain('test-app-password');
	});
});
