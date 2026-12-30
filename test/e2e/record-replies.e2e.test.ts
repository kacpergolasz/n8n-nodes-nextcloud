/* eslint-disable @n8n/community-nodes/no-restricted-globals, @n8n/community-nodes/no-restricted-imports -- dev-only e2e harness, never published (package files: dist) */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { inject } from 'vitest';

import { authenticatedRawCall, authenticatedRawRequest } from './http';
import { compose, ensureApp, occ } from './nextcloud';
import { ADMIN } from './oauth2';

/**
 * Records raw Nextcloud reply bodies for the operation tests' fake transport.
 * Runs only when RECORD_REPLIES=1, so the normal e2e suite is unchanged.
 *
 * Re-record: RECORD_REPLIES=1 npm run test:e2e -- record-replies
 */
const REPLIES_ROOT = fileURLToPath(new URL('../fixtures/replies/', import.meta.url));
const DECK_API = '/index.php/apps/deck/api/v1.0';
const NEWS_API = '/index.php/apps/news/api/v1-3';
const FILES_DAV = `/remote.php/dav/files/${ADMIN.user}`;
const OCS_SHARES_API = '/ocs/v2.php/apps/files_sharing/api/v1/shares';
const OCS_VALIDATE_API = '/ocs/v2.php/apps/password_policy/api/v1/validate?format=json';
const RUN_ID = Date.now().toString(36);
const AUTH_HEADER = `Basic ${Buffer.from(`${ADMIN.user}:${ADMIN.password}`).toString('base64')}`;

const recording = process.env.RECORD_REPLIES === '1';
const describeRecord = recording ? describe : describe.skip;

const { nextcloudUrl } = inject('e2e');

let nextcloudVersion = 'unknown';

async function fetchNextcloudVersion(): Promise<string> {
	const response = await fetch(`${nextcloudUrl}/status.php`);
	if (!response.ok) throw new Error(`status.php answered ${response.status}`);
	const status = (await response.json()) as { versionstring?: string };
	return status.versionstring ?? 'unknown';
}

interface DeckBoardLike {
	id: number;
	title?: string;
	color?: string;
	archived?: boolean;
	deletedAt?: number;
}

interface DeckStackLike {
	id: number;
	cards?: DeckCardLike[];
}

interface DeckCardLike {
	id: number;
	stackId?: number;
	title?: string;
	description?: string | null;
	duedate?: string | null;
	type?: string;
	order?: number;
	owner?: string | { primaryKey?: string; uid?: string };
}

interface NewsFolderLike {
	id: number;
	name: string;
}

interface NewsFeedLike {
	id: number;
	url: string;
	title: string;
	folderId?: number | null;
}

interface NewsItemLike {
	id: number;
}

const FAVICON_PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function callJson<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
	const reply = await authenticatedRawRequest(nextcloudUrl, AUTH_HEADER, method, path, body);
	if (reply.status < 200 || reply.status >= 300) {
		throw new Error(`${method} ${path} -> ${reply.status}: ${reply.text.slice(0, 500)}`);
	}
	return (reply.text ? JSON.parse(reply.text) : undefined) as T;
}

async function record(
	app: 'deck' | 'news' | 'files' | 'calendar',
	name: string,
	method: string,
	path: string,
	options: {
		body?: unknown;
		rawBody?: string | Buffer;
		headers?: Record<string, string>;
		extension?: 'json' | 'xml' | 'ics' | 'bin';
		authHeader?: string;
		requireImage?: boolean;
		headerNotes?: string[];
	} = {},
): Promise<unknown> {
	const authHeader = options.authHeader ?? AUTH_HEADER;
	const reply =
		options.rawBody !== undefined || options.headers !== undefined
			? await authenticatedRawCall(nextcloudUrl, authHeader, method, path, {
					headers: options.headers,
					body:
						options.rawBody !== undefined
							? options.rawBody
							: options.body === undefined
								? undefined
								: JSON.stringify(options.body),
				})
			: await authenticatedRawRequest(nextcloudUrl, authHeader, method, path, options.body);
	const ok = (reply.status >= 200 && reply.status < 300) || reply.status === 207;
	if (!ok) {
		throw new Error(
			`Recording ${app}/${name} failed: ${method} ${path} -> ${reply.status}: ` +
				reply.text.slice(0, 500),
		);
	}
	if (options.requireImage) {
		const contentType = reply.headers.get('content-type') ?? '';
		if (!contentType.startsWith('image/') || reply.body.length === 0) {
			throw new Error(
				`Recording ${app}/${name} expected an image reply, got ${contentType || 'no content-type'} ` +
					`(${reply.body.length} bytes)`,
			);
		}
	}
	const extension = options.extension ?? 'json';
	const header = [
		`# request: ${method} ${path}`,
		`# status: ${reply.status}`,
		`# nextcloud: ${nextcloudVersion}`,
		...(options.headerNotes ?? []).map((note) => `# ${note}`),
		'# ---',
		'',
	].join('\n');
	const dir = join(REPLIES_ROOT, app);
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, `${name}.${extension}`),
		Buffer.concat([Buffer.from(header, 'utf8'), reply.body]),
	);
	if (extension === 'json') {
		return reply.text ? JSON.parse(reply.text) : '';
	}
	return reply.body;
}

function publishNewsFeed(fileName: string, faviconName: string, title: string): string {
	occ('config:system:set', 'allow_local_remote_servers', '--value=true', '--type=boolean');
	const xml = (
		`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>` +
		`<title>${title}</title><link>http://localhost/</link><description>e2e</description>` +
		`<image><url>http://localhost/${faviconName}</url><title>${title}</title>` +
		`<link>http://localhost/</link></image>` +
		[1, 2, 3]
			.map(
				(n) =>
					`<item><title>Item ${n}</title><link>http://localhost/e2e/${RUN_ID}/${n}</link>` +
					`<guid>e2e-${RUN_ID}-${n}</guid><description>Item ${n}</description>` +
					`<pubDate>Sun, 20 Dec 2026 1${n}:00:00 GMT</pubDate></item>`,
			)
			.join('') +
		`</channel></rss>`
	).replace(/'/g, "'\\''");
	compose(
		'exec',
		'-T',
		'nextcloud',
		'sh',
		'-c',
		`printf '%s' '${xml}' > /var/www/html/${fileName}`,
	);
	compose(
		'exec',
		'-T',
		'nextcloud',
		'sh',
		'-c',
		`printf '%s' '${FAVICON_PNG_BASE64}' | base64 -d > /var/www/html/${faviconName}`,
	);
	return `http://localhost/${fileName}`;
}

function feedUrlHash(feedUrl: string): string {
	return createHash('md5').update(feedUrl, 'utf8').digest('hex');
}

function ownerUid(card: DeckCardLike): string {
	if (typeof card.owner === 'string' && card.owner.trim()) {
		return card.owner.trim();
	}
	if (card.owner && typeof card.owner === 'object') {
		return card.owner.uid?.trim() || card.owner.primaryKey?.trim() || '';
	}
	return '';
}

const CALENDAR_ROOT = `/remote.php/dav/calendars/${ADMIN.user}`;
const CALENDAR_HOME = `${CALENDAR_ROOT}/`;
const CALENDAR_PERSONAL = `${CALENDAR_ROOT}/personal/`;
const CALENDAR_EVENT_ID = 'n8n-suite-tzid';
const CALENDAR_EVENT_PATH = `${CALENDAR_PERSONAL}${CALENDAR_EVENT_ID}.ics`;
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
const CALENDAR_EVENTS_REPORT_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<cal:calendar-query xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
	<d:prop>
		<d:getetag />
		<cal:calendar-data />
	</d:prop>
	<cal:filter>
		<cal:comp-filter name="VCALENDAR">
			<cal:comp-filter name="VEVENT">
				<cal:time-range start="20300701T000000Z" end="20300801T000000Z" />
			</cal:comp-filter>
		</cal:comp-filter>
	</cal:filter>
</cal:calendar-query>`;
// A non-UTC TZID with its VTIMEZONE block: #121 needs this as its real input.
const CALENDAR_TZID_ICS = [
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
	`UID:${CALENDAR_EVENT_ID}@example.com`,
	'DTSTAMP:20300701T120000Z',
	'DTSTART;TZID=Europe/Warsaw:20300715T100000',
	'DTEND;TZID=Europe/Warsaw:20300715T110000',
	'SUMMARY:E2E TZID event',
	'END:VEVENT',
	'END:VCALENDAR',
].join('\r\n');

const FILES_PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:">
	<d:prop>
		<d:getetag />
		<d:getcontenttype />
		<d:getcontentlength />
		<d:getlastmodified />
		<d:resourcetype />
	</d:prop>
</d:propfind>`;

const FILES_DAV_HEADERS = {
	Depth: '1',
	'Content-Type': 'application/xml; charset=utf-8',
	Accept: 'application/xml',
};

const OCS_JSON_HEADERS = {
	'OCS-APIRequest': 'true',
	Accept: 'application/json',
};

const OCS_FORM_HEADERS = {
	...OCS_JSON_HEADERS,
	'Content-Type': 'application/x-www-form-urlencoded',
};

const OCS_JSON_BODY_HEADERS = {
	...OCS_JSON_HEADERS,
	'Content-Type': 'application/json',
};

function filesHref(...segments: string[]): string {
	return `${FILES_DAV}/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`;
}

function propfindHrefs(xml: string): string[] {
	const hrefs: string[] = [];
	const pattern = /<[^>]*:?response>[\s\S]*?<[^>]*:?href>([^<]+)<\/[^>]*:?href>/gi;
	let match: RegExpExecArray | null;
	while ((match = pattern.exec(xml)) !== null) {
		hrefs.push(match[1].trim());
	}
	return hrefs;
}

async function callRaw(
	method: string,
	path: string,
	request: { headers?: Record<string, string>; body?: string | Buffer } = {},
): Promise<Awaited<ReturnType<typeof authenticatedRawCall>>> {
	return await authenticatedRawCall(nextcloudUrl, AUTH_HEADER, method, path, request);
}

/** A setup call that must succeed, or the fixtures recorded after it are wrong. */
async function callRawOk(
	method: string,
	path: string,
	request: Parameters<typeof callRaw>[2],
): Promise<void> {
	const reply = await callRaw(method, path, request);
	if (reply.status < 200 || reply.status >= 300) {
		throw new Error(`${method} ${path} -> ${reply.status}: ${reply.text.slice(0, 300)}`);
	}
}

async function cleanFilesRoot(): Promise<void> {
	const listing = await callRaw('PROPFIND', FILES_DAV, {
		headers: FILES_DAV_HEADERS,
		body: FILES_PROPFIND_BODY,
	});
	if (listing.status !== 207) {
		throw new Error(`Files root PROPFIND -> ${listing.status}: ${listing.text.slice(0, 300)}`);
	}
	const self = FILES_DAV;
	for (const href of propfindHrefs(listing.text)) {
		if (href.replace(/\/+$/, '') === self) continue;
		const removed = await callRaw('DELETE', href, { headers: {} });
		if (removed.status >= 300 && removed.status !== 404) {
			throw new Error(`Removing ${href} -> ${removed.status}: ${removed.text.slice(0, 300)}`);
		}
	}
}

const SHARE_USER = 'e2e-sharee';

function ensureShareUser(): void {
	const users = JSON.parse(occ('user:list', '--output=json')) as Record<string, unknown>;
	if (SHARE_USER in users) return;
	compose(
		'exec',
		'-T',
		'-e',
		`OC_PASS=${SHARE_USER}-password`,
		'-u',
		'www-data',
		'nextcloud',
		'php',
		'occ',
		'user:add',
		'--password-from-env',
		SHARE_USER,
	);
}

async function cleanOcsShares(): Promise<void> {
	const reply = await authenticatedRawRequest(
		nextcloudUrl,
		AUTH_HEADER,
		'GET',
		`${OCS_SHARES_API}?format=json`,
	);
	if (reply.status < 200 || reply.status >= 300) {
		throw new Error(`Listing shares -> ${reply.status}: ${reply.text.slice(0, 300)}`);
	}
	const parsed = JSON.parse(reply.text) as { ocs?: { data?: Array<{ id: number | string }> } };
	for (const share of parsed.ocs?.data ?? []) {
		const removed = await callRaw('DELETE', `${OCS_SHARES_API}/${share.id}?format=json`, {
			headers: OCS_JSON_HEADERS,
		});
		if (removed.status >= 300 && removed.status !== 404) {
			throw new Error(
				`Removing share ${share.id} -> ${removed.status}: ${removed.text.slice(0, 300)}`,
			);
		}
	}
}

/** Fails the recording when the server's verdict is not the one the fixture header names. */
async function recordPasswordValidation(
	variant: 'pass' | 'fail',
	password: string,
	passed: boolean,
): Promise<void> {
	const reply = (await record('files', `password.validate.${variant}`, 'POST', OCS_VALIDATE_API, {
		headers: OCS_JSON_BODY_HEADERS,
		rawBody: JSON.stringify({ password, context: 'sharing' }),
		headerNotes: [`validation: ${passed ? 'passed' : 'failed'}`],
	})) as { ocs: { data: { passed?: boolean } } };
	if (reply.ocs.data.passed !== passed) {
		throw new Error(
			`password.validate.${variant}: expected passed=${passed}, got ${JSON.stringify(reply.ocs.data)}`,
		);
	}
}

async function recordFilesResponses(): Promise<void> {
	await cleanOcsShares();
	await cleanFilesRoot();
	ensureShareUser();

	const reportBytes = Buffer.from('E2E Files report fixture\n');
	const notesBytes = Buffer.from('E2E Files notes fixture\n');
	const percentBytes = Buffer.from('E2E Files percent fixture\n');

	await record('files', 'file.upload', 'PUT', filesHref('report.pdf'), {
		rawBody: reportBytes,
		headers: { 'Content-Type': 'application/pdf' },
	});
	await callRawOk('PUT', filesHref('notes.txt'), {
		headers: { 'Content-Type': 'text/plain' },
		body: notesBytes,
	});
	await record('files', 'folder.create', 'MKCOL', filesHref('Subfolder'), { headers: {} });
	await record('files', 'file.download', 'GET', filesHref('report.pdf'), {
		headers: {},
		extension: 'bin',
	});
	await record('files', 'folder.list.empty', 'PROPFIND', filesHref('Subfolder'), {
		headers: FILES_DAV_HEADERS,
		rawBody: FILES_PROPFIND_BODY,
		extension: 'xml',
	});
	await record('files', 'folder.list', 'PROPFIND', FILES_DAV, {
		headers: FILES_DAV_HEADERS,
		rawBody: FILES_PROPFIND_BODY,
		extension: 'xml',
	});

	await record('files', 'file.copy', 'COPY', filesHref('report.pdf'), {
		headers: {
			Destination: filesHref('copied.pdf'),
			Overwrite: 'T',
		},
	});
	await record('files', 'file.move', 'MOVE', filesHref('copied.pdf'), {
		headers: {
			Destination: filesHref('moved.pdf'),
			Overwrite: 'F',
		},
	});
	await record('files', 'file.delete', 'DELETE', filesHref('moved.pdf'), { headers: {} });

	await record('files', 'folder.copy', 'COPY', filesHref('Subfolder'), {
		headers: {
			Destination: filesHref('Subfolder Copy'),
			Overwrite: 'T',
		},
	});
	await record('files', 'folder.move', 'MOVE', filesHref('Subfolder Copy'), {
		headers: {
			Destination: filesHref('Subfolder Moved'),
			Overwrite: 'F',
		},
	});
	await record('files', 'folder.delete', 'DELETE', filesHref('Subfolder Moved'), {
		headers: {},
	});

	await callRawOk('MKCOL', filesHref('Percent'), { headers: {} });
	await callRawOk('PUT', filesHref('Percent', '100% done.txt'), {
		headers: { 'Content-Type': 'text/plain' },
		body: percentBytes,
	});
	await record('files', 'folder.list.percent', 'PROPFIND', filesHref('Percent'), {
		headers: FILES_DAV_HEADERS,
		rawBody: FILES_PROPFIND_BODY,
		extension: 'xml',
	});

	const shareOneReply = (await record(
		'files',
		'share.create',
		'POST',
		`${OCS_SHARES_API}?format=json`,
		{
			headers: OCS_FORM_HEADERS,
			rawBody: new URLSearchParams({
				path: '/report.pdf',
				shareType: '0',
				shareWith: SHARE_USER,
				permissions: '1',
			}).toString(),
		},
	)) as { ocs: { data: { id: number | string } } };
	const shareOneId = shareOneReply.ocs.data.id;
	const createShareRaw = async (body: Record<string, string>): Promise<number | string> => {
		const reply = await callRaw('POST', `${OCS_SHARES_API}?format=json`, {
			headers: OCS_FORM_HEADERS,
			body: new URLSearchParams(body).toString(),
		});
		if (reply.status < 200 || reply.status >= 300) {
			throw new Error(`Share create -> ${reply.status}: ${reply.text.slice(0, 300)}`);
		}
		const parsed = JSON.parse(reply.text) as { ocs: { data: { id: number | string } } };
		return parsed.ocs.data.id;
	};
	const shareTwoId = await createShareRaw({
		path: '/Subfolder',
		shareType: '0',
		shareWith: SHARE_USER,
		permissions: '1',
	});
	const shareThreeId = await createShareRaw({
		path: '/notes.txt',
		shareType: '0',
		shareWith: SHARE_USER,
		permissions: '1',
	});

	await record('files', 'share.get', 'GET', `${OCS_SHARES_API}/${shareOneId}?format=json`, {
		headers: OCS_JSON_HEADERS,
	});
	await record('files', 'share.list', 'GET', `${OCS_SHARES_API}?format=json`, {
		headers: OCS_JSON_HEADERS,
	});
	await record('files', 'share.update', 'PUT', `${OCS_SHARES_API}/${shareOneId}?format=json`, {
		headers: OCS_FORM_HEADERS,
		rawBody: new URLSearchParams({ permissions: '1' }).toString(),
	});
	await record('files', 'share.delete', 'DELETE', `${OCS_SHARES_API}/${shareThreeId}?format=json`, {
		headers: OCS_JSON_HEADERS,
	});

	await recordPasswordValidation('pass', 'Very-Long-Valid-Password-123!@#', true);
	await recordPasswordValidation('fail', 'short', false);

	await callRaw('DELETE', `${OCS_SHARES_API}/${shareOneId}?format=json`, {
		headers: OCS_JSON_HEADERS,
	});
	await callRaw('DELETE', `${OCS_SHARES_API}/${shareTwoId}?format=json`, {
		headers: OCS_JSON_HEADERS,
	});
}

async function recordCalendarResponses(): Promise<void> {
	ensureApp('calendar');
	// Start from only the seeded welcome event: remove earlier recording leftovers and test events.
	const listing = await callRaw('PROPFIND', CALENDAR_PERSONAL, {
		headers: CALENDAR_DAV_HEADERS,
		body: CALENDAR_EVENTS_PROPFIND_BODY,
	});
	if (listing.status !== 207) {
		throw new Error(`Calendar PROPFIND -> ${listing.status}: ${listing.text.slice(0, 300)}`);
	}
	const welcomeHrefs = propfindHrefs(listing.text).filter((href) => href.endsWith('.ics'));
	const welcomeEvents = welcomeHrefs.filter(
		(href) => !href.includes(`/${CALENDAR_EVENT_ID}.ics`) && !href.includes('/e2e-'),
	);
	for (const href of welcomeHrefs) {
		if (welcomeEvents.includes(href)) continue;
		const removed = await callRaw('DELETE', href, { headers: {} });
		if (removed.status >= 300 && removed.status !== 404) {
			throw new Error(`Removing event ${href} -> ${removed.status}: ${removed.text.slice(0, 300)}`);
		}
	}

	await record('calendar', 'calendars.list', 'PROPFIND', CALENDAR_HOME, {
		headers: CALENDAR_DAV_HEADERS,
		rawBody: CALENDAR_PROPFIND_BODY,
		extension: 'xml',
	});

	await record('calendar', 'event.create', 'PUT', CALENDAR_EVENT_PATH, {
		headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
		rawBody: CALENDAR_TZID_ICS,
	});
	await record('calendar', 'event.get', 'GET', CALENDAR_EVENT_PATH, {
		headers: { Accept: 'text/calendar' },
		extension: 'ics',
	});
	await record('calendar', 'events.list', 'PROPFIND', CALENDAR_PERSONAL, {
		headers: CALENDAR_DAV_HEADERS,
		rawBody: CALENDAR_EVENTS_PROPFIND_BODY,
		extension: 'xml',
	});
	await record('calendar', 'events.report', 'REPORT', CALENDAR_PERSONAL, {
		headers: CALENDAR_DAV_HEADERS,
		rawBody: CALENDAR_EVENTS_REPORT_BODY,
		extension: 'xml',
		headerNotes: ['time-range: 20300701T000000Z..20300801T000000Z'],
	});
	const updatedIcs = CALENDAR_TZID_ICS.replace(
		'SUMMARY:E2E TZID event',
		'SUMMARY:E2E TZID event updated',
	);
	await record('calendar', 'event.update', 'PUT', CALENDAR_EVENT_PATH, {
		headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
		rawBody: updatedIcs,
	});
	await record('calendar', 'event.delete', 'DELETE', CALENDAR_EVENT_PATH, { headers: {} });
}

describeRecord('record raw Nextcloud replies', () => {
	beforeAll(async () => {
		nextcloudVersion = await fetchNextcloudVersion();
	});

	async function waitForDeck(): Promise<DeckBoardLike[]> {
		ensureApp('deck');
		for (let attempt = 0; attempt < 30; attempt += 1) {
			const reply = await authenticatedRawRequest(
				nextcloudUrl,
				AUTH_HEADER,
				'GET',
				`${DECK_API}/boards`,
			);
			if (reply.status === 200) {
				return JSON.parse(reply.text) as DeckBoardLike[];
			}
			if (reply.status !== 404) {
				throw new Error(`GET ${DECK_API}/boards -> ${reply.status}: ${reply.text.slice(0, 300)}`);
			}
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		throw new Error(`Deck API did not become ready: GET ${DECK_API}/boards still 404`);
	}

	it('records Deck replies', async () => {
		// Empty active boards list. Deck keeps a soft-deleted welcome board in GET /boards,
		// so the raw reply still has a deletedAt row; the node filters it to an empty list.
		const existingBoards = await waitForDeck();
		for (const board of existingBoards.filter((candidate) => !candidate.deletedAt)) {
			await callJson('DELETE', `${DECK_API}/boards/${board.id}`);
		}
		const afterBoardCleanup = await callJson<DeckBoardLike[]>('GET', `${DECK_API}/boards`);
		if (afterBoardCleanup.some((board) => !board.deletedAt)) {
			throw new Error(`Deck still has active boards: ${JSON.stringify(afterBoardCleanup)}`);
		}
		await record('deck', 'boards.list.empty', 'GET', `${DECK_API}/boards`);

		const boardA = (await record('deck', 'board.create', 'POST', `${DECK_API}/boards`, {
			body: { title: 'E2E Deck Board A', color: '0082c9' },
		})) as DeckBoardLike;
		const boardB = await callJson<DeckBoardLike>('POST', `${DECK_API}/boards`, {
			title: 'E2E Deck Board B',
			color: 'ff0000',
		});

		await record('deck', 'boards.list', 'GET', `${DECK_API}/boards`);
		const boardGet = (await record(
			'deck',
			'board.get',
			'GET',
			`${DECK_API}/boards/${boardA.id}`,
		)) as DeckBoardLike;

		await record('deck', 'board.update', 'PUT', `${DECK_API}/boards/${boardA.id}`, {
			body: {
				title: `${String(boardGet.title ?? boardA.title)} updated`,
				color: '00ff00',
				archived: boardGet.archived ?? false,
			},
		});

		await record('deck', 'board.delete', 'DELETE', `${DECK_API}/boards/${boardB.id}`);

		// Empty stacks list on board A.
		const defaultStacks = await callJson<DeckStackLike[]>(
			'GET',
			`${DECK_API}/boards/${boardA.id}/stacks`,
		);
		for (const stack of defaultStacks) {
			await callJson('DELETE', `${DECK_API}/boards/${boardA.id}/stacks/${stack.id}`);
		}
		const afterStackCleanup = await callJson<DeckStackLike[]>(
			'GET',
			`${DECK_API}/boards/${boardA.id}/stacks`,
		);
		if (afterStackCleanup.length !== 0) {
			throw new Error(`Deck board A still has stacks: ${JSON.stringify(afterStackCleanup)}`);
		}
		await record('deck', 'stacks.list.empty', 'GET', `${DECK_API}/boards/${boardA.id}/stacks`);

		const stackOne = (await record(
			'deck',
			'stack.create',
			'POST',
			`${DECK_API}/boards/${boardA.id}/stacks`,
			{ body: { title: 'E2E Deck Stack One', order: 0 } },
		)) as DeckStackLike;
		const stackTwo = await callJson<DeckStackLike>(
			'POST',
			`${DECK_API}/boards/${boardA.id}/stacks`,
			{ title: 'E2E Deck Stack Two', order: 1 },
		);

		const cardOne = (await record(
			'deck',
			'card.create',
			'POST',
			`${DECK_API}/boards/${boardA.id}/stacks/${stackOne.id}/cards`,
			{
				body: {
					title: 'E2E Deck Card One',
					type: 'plain',
					order: 0,
					description: 'First recorded card',
					duedate: null,
				},
			},
		)) as DeckCardLike;
		const cardTwo = await callJson<DeckCardLike>(
			'POST',
			`${DECK_API}/boards/${boardA.id}/stacks/${stackTwo.id}/cards`,
			{
				title: 'E2E Deck Card Two',
				type: 'plain',
				order: 0,
				description: 'Second recorded card',
				duedate: null,
			},
		);

		await record('deck', 'stacks.list', 'GET', `${DECK_API}/boards/${boardA.id}/stacks`);

		const cardOneStackId = cardOne.stackId ?? stackOne.id;
		const cardOneUrl = `${DECK_API}/boards/${boardA.id}/stacks/${cardOneStackId}/cards/${cardOne.id}`;
		await record('deck', 'card.get', 'GET', cardOneUrl);
		const currentCard = await callJson<DeckCardLike>('GET', cardOneUrl);
		await record('deck', 'card.update', 'PUT', cardOneUrl, {
			body: {
				title: `${String(currentCard.title ?? cardOne.title)} updated`,
				description: currentCard.description ?? '',
				duedate: currentCard.duedate ?? null,
				type: currentCard.type ?? 'plain',
				order: currentCard.order ?? 0,
				owner: ownerUid(currentCard),
			},
		});

		await record(
			'deck',
			'card.delete',
			'DELETE',
			`${DECK_API}/boards/${boardA.id}/stacks/${stackTwo.id}/cards/${cardTwo.id}`,
		);

		await record(
			'deck',
			'card.reorder',
			'PUT',
			`${DECK_API}/boards/${boardA.id}/stacks/${stackTwo.id}/cards/${cardOne.id}/reorder`,
			{ body: { order: 0, stackId: stackTwo.id } },
		);
	});

	it('records News replies', async () => {
		ensureApp('news');

		// Start from empty lists so the recorded list fixtures hold only this run's entities.
		const existingFolders = await callJson<NewsFolderLike[] | { folders: NewsFolderLike[] }>(
			'GET',
			`${NEWS_API}/folders`,
		);
		const folderRows = Array.isArray(existingFolders) ? existingFolders : existingFolders.folders;
		for (const folder of folderRows) {
			await callJson('DELETE', `${NEWS_API}/folders/${folder.id}`);
		}
		const existingFeeds = await callJson<NewsFeedLike[] | { feeds: NewsFeedLike[] }>(
			'GET',
			`${NEWS_API}/feeds`,
		);
		const feedRows = Array.isArray(existingFeeds) ? existingFeeds : existingFeeds.feeds;
		for (const feed of feedRows) {
			await callJson('DELETE', `${NEWS_API}/feeds/${feed.id}`);
		}

		const folderOne = (await record('news', 'folder.create', 'POST', `${NEWS_API}/folders`, {
			body: { name: `E2E News Folder One ${RUN_ID}` },
		})) as unknown as { folders: NewsFolderLike[] };
		const folderOneId = folderOne.folders[0].id;
		const folderTwo = await callJson<{ folders: NewsFolderLike[] }>('POST', `${NEWS_API}/folders`, {
			name: `E2E News Folder Two ${RUN_ID}`,
		});
		const folderTwoId = folderTwo.folders[0].id;

		await record('news', 'folders.list', 'GET', `${NEWS_API}/folders`);

		const feedOneUrl = publishNewsFeed(
			`e2e-news-feed-one-${RUN_ID}.html`,
			`e2e-news-favicon-one-${RUN_ID}.png`,
			`E2E News Feed One ${RUN_ID}`,
		);
		const feedOneReply = (await record('news', 'feed.create', 'POST', `${NEWS_API}/feeds`, {
			body: { url: feedOneUrl, folderId: folderOneId },
		})) as unknown as { feeds: NewsFeedLike[] };
		const feedOne = feedOneReply.feeds[0];

		const feedTwoUrl = publishNewsFeed(
			`e2e-news-feed-two-${RUN_ID}.html`,
			`e2e-news-favicon-two-${RUN_ID}.png`,
			`E2E News Feed Two ${RUN_ID}`,
		);
		const feedTwo = (
			await callJson<{ feeds: NewsFeedLike[] }>('POST', `${NEWS_API}/feeds`, {
				url: feedTwoUrl,
				folderId: folderTwoId,
			})
		).feeds[0];

		await record('news', 'feeds.list', 'GET', `${NEWS_API}/feeds`);

		await record('news', 'feed.rename', 'POST', `${NEWS_API}/feeds/${feedOne.id}/rename`, {
			body: { feedTitle: `E2E News Feed One renamed ${RUN_ID}` },
		});
		await record('news', 'feed.move', 'POST', `${NEWS_API}/feeds/${feedTwo.id}/move`, {
			body: { folderId: folderOneId },
		});

		const allItems = await callJson<{ items: NewsItemLike[] }>(
			'GET',
			`${NEWS_API}/items?type=0&id=${feedOne.id}&batchSize=-1&getRead=true`,
		);
		if (allItems.items.length < 3) {
			throw new Error(`expected at least 3 News items, got ${allItems.items.length}`);
		}
		const itemIds = allItems.items.map((item) => item.id);
		const highestItemId = Math.max(...itemIds);

		await record('news', 'feed.read', 'POST', `${NEWS_API}/feeds/${feedOne.id}/read`, {
			body: { newestItemId: highestItemId },
		});

		await record(
			'news',
			'items.list.full',
			'GET',
			`${NEWS_API}/items?batchSize=3&offset=0&type=0&id=${feedOne.id}&getRead=true&oldestFirst=false`,
		);
		await record(
			'news',
			'items.list.short',
			'GET',
			`${NEWS_API}/items?batchSize=10&offset=0&type=0&id=${feedOne.id}&getRead=true&oldestFirst=false`,
		);

		for (const action of ['read', 'unread', 'star', 'unstar'] as const) {
			await record('news', `item.${action}`, 'POST', `${NEWS_API}/items/${itemIds[0]}/${action}`);
		}
		for (const action of ['read', 'unread', 'star', 'unstar'] as const) {
			await record('news', `items.${action}`, 'POST', `${NEWS_API}/items/${action}/multiple`, {
				body: { itemIds: itemIds.slice(1, 3) },
			});
		}

		await record('news', 'feed.favicon', 'GET', `${NEWS_API}/favicon/${feedUrlHash(feedOne.url)}`, {
			extension: 'bin',
			requireImage: true,
		});

		await record('news', 'feed.delete', 'DELETE', `${NEWS_API}/feeds/${feedTwo.id}`);
		await record('news', 'folder.delete', 'DELETE', `${NEWS_API}/folders/${folderTwoId}`);
		await record('news', 'folder.rename', 'PUT', `${NEWS_API}/folders/${folderOneId}`, {
			body: { name: `E2E News Folder One renamed ${RUN_ID}` },
		});

		await callJson('DELETE', `${NEWS_API}/feeds/${feedOne.id}`);
		await callJson('DELETE', `${NEWS_API}/folders/${folderOneId}`);
	});

	it('records Files replies', async () => {
		await recordFilesResponses();
	});

	it('records Calendar replies', async () => {
		await recordCalendarResponses();
	});
});
