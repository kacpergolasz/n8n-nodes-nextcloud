import type { IDataObject } from 'n8n-workflow';

import { loadReply, runListSearch, runPoll } from '../../shared/test/executeHarness';
import { LAST_TIME_CHECKED_KEY } from '../../shared/pollHelpers';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudFilesTrigger } from '../NextcloudFilesTrigger.node';
import { SNAPSHOT_KEY, WATCHED_FOLDER_KEY } from '../pollDirectory';

const FILES_ROOT = 'https://cloud.example.com/remote.php/dav/files/admin';
const PROPFIND_HEADERS = {
	Depth: '1',
	'Content-Type': 'application/xml; charset=utf-8',
	Accept: 'application/xml',
};
const PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:">
	<d:prop>
		<d:getetag />
		<d:getcontenttype />
		<d:getcontentlength />
		<d:getlastmodified />
		<d:resourcetype />
	</d:prop>
</d:propfind>`;

function locator(value: string) {
	return { mode: 'id', value };
}

function fileBlock(xml: string, href: string): string {
	const block = xml
		.split(/<[^>]*:?response>/i)
		.slice(1)
		.find((candidate) => candidate.includes(`<d:href>${href}</d:href>`));
	if (!block) throw new Error(`No recorded response for ${href}`);
	return block;
}

const TAG_PATTERNS: Record<string, RegExp> = {
	href: /<[^>]*:?href[^>]*>([\s\S]*?)<\/[^>]*:?href>/i,
	getcontentlength: /<[^>]*:?getcontentlength[^>]*>([\s\S]*?)<\/[^>]*:?getcontentlength>/i,
	getlastmodified: /<[^>]*:?getlastmodified[^>]*>([\s\S]*?)<\/[^>]*:?getlastmodified>/i,
	getcontenttype: /<[^>]*:?getcontenttype[^>]*>([\s\S]*?)<\/[^>]*:?getcontenttype>/i,
	getetag: /<[^>]*:?getetag[^>]*>([\s\S]*?)<\/[^>]*:?getetag>/i,
};

function tagValue(block: string, tagName: string): string | undefined {
	const pattern = TAG_PATTERNS[tagName];
	if (!pattern) throw new Error(`Unknown tag ${tagName}`);
	const match = block.match(pattern);
	return match?.[1]?.trim();
}

const folderListXml = loadReply('files', 'folder.list') as string;
const reportHref = '/remote.php/dav/files/admin/report.pdf';
const reportBlock = fileBlock(folderListXml, reportHref);
const originalEtag = tagValue(reportBlock, 'getetag');
const reportLastModified = tagValue(reportBlock, 'getlastmodified');
const reportSizeRaw = tagValue(reportBlock, 'getcontentlength');
const reportContentType = tagValue(reportBlock, 'getcontenttype');
if (!originalEtag || reportLastModified === undefined || reportSizeRaw === undefined) {
	throw new Error('folder.list fixture is missing report.pdf properties');
}
// The node returns the etag's XML entities undecoded today (#184).
const changedEtag = '&quot;changed-etag&quot;';
const changedListingXml = folderListXml.replace(originalEtag, changedEtag);
if (changedListingXml === folderListXml) {
	throw new Error('Could not build the changed listing from the recorded fixture');
}

function expectPropfind(request: {
	credentialName: string;
	method: string;
	url: string;
	headers?: Record<string, unknown>;
	body?: unknown;
	options: { json?: boolean; encoding?: string };
}) {
	expect(request.credentialName).toBe('nextcloudApi');
	expect(request.method).toBe('PROPFIND');
	expect(request.url).toBe(FILES_ROOT);
	expect(request.headers).toEqual(PROPFIND_HEADERS);
	expect(request.body).toBe(PROPFIND_BODY);
	expect(request.options.json).toBe(false);
	expect(request.options.encoding).toBeUndefined();
}

describe('NextcloudFilesTrigger operations through poll', () => {
	const node = new NextcloudFilesTrigger();
	const items = [
		{
			params: {
				folderToWatch: locator('/'),
				event: ['fileCreated', 'fileUpdated', 'folderCreated', 'folderUpdated'],
			},
		},
	];

	it('seeds, emits a change, then returns null when the same listing repeats', async () => {
		const staticData: IDataObject = {};

		const seed = await runPoll(node, {
			items,
			replies: [folderListXml],
			staticData,
		});

		expect(seed.output).toBeNull();
		expect(seed.requests).toHaveLength(1);
		expectPropfind(seed.requests[0]);
		expect(staticData[SNAPSHOT_KEY]).toBeDefined();
		expect(staticData[WATCHED_FOLDER_KEY]).toBe('/');
		expect(staticData[LAST_TIME_CHECKED_KEY]).toBeDefined();

		const changed = await runPoll(node, {
			items,
			replies: [changedListingXml],
			staticData,
		});

		expect(changed.requests).toHaveLength(1);
		expectPropfind(changed.requests[0]);
		expect(changed.output).toEqual([
			[
				{
					json: {
						event: 'fileUpdated',
						path: '/report.pdf',
						basename: 'report.pdf',
						isFolder: false,
						etag: changedEtag,
						lastModified: reportLastModified,
						href: reportHref,
						size: Number(reportSizeRaw),
						contentType: reportContentType,
					},
				},
			],
		]);
		expect(Object.keys(staticData[SNAPSHOT_KEY] as IDataObject).sort()).toEqual([
			'/Subfolder',
			'/notes.txt',
			'/report.pdf',
		]);
		expect((staticData[SNAPSHOT_KEY] as IDataObject)['/report.pdf']).toEqual({
			isFolder: false,
			etag: changedEtag,
			lastModified: reportLastModified,
		});

		const unchanged = await runPoll(node, {
			items,
			replies: [changedListingXml],
			staticData,
		});

		expect(unchanged.requests).toHaveLength(1);
		expectPropfind(unchanged.requests[0]);
		expect(unchanged.output).toBeNull();
	});
});

describe('NextcloudFilesTrigger poll state', () => {
	const node = new NextcloudFilesTrigger();
	const items = [{ params: { folderToWatch: locator('/'), event: ['fileUpdated'] } }];

	it('leaves the snapshot alone on a manual test step', async () => {
		const staticData: IDataObject = {};
		await runPoll(node, { items, replies: [folderListXml], staticData });
		const seeded = structuredClone(staticData);

		const manual = await runPoll(node, {
			items,
			replies: [changedListingXml],
			staticData,
			mode: 'manual',
		});

		expect(manual.output).not.toBeNull();
		expect(staticData).toEqual(seeded);
	});

	it('fails activation when the first listing is refused, then stays quiet once seeded', async () => {
		const refused = Object.assign(new Error('Forbidden'), { statusCode: 403 });
		const staticData: IDataObject = {};

		await expect(runPoll(node, { items, replies: [refused], staticData })).rejects.toThrow();

		await runPoll(node, { items, replies: [folderListXml], staticData });
		const seeded = structuredClone(staticData);
		const later = await runPoll(node, { items, replies: [refused], staticData });

		expect(later.output).toBeNull();
		expect(staticData).toEqual(seeded);
	});
});

describe('NextcloudFilesTrigger folder picker through listSearch', () => {
	const emptyListing = '<d:multistatus xmlns:d="DAV:"></d:multistatus>';

	it('offers folders only', async () => {
		const { result } = await runListSearch(getFolders, {
			replies: [folderListXml, emptyListing],
		});

		expect(result.results).toEqual([{ name: '📁 Subfolder', value: '/Subfolder' }]);
	});

	it('serves the second page from the first listing', async () => {
		const names = Array.from(
			{ length: 60 },
			(_, index) => `page-${String(index).padStart(2, '0')}`,
		);
		const listing = `<d:multistatus xmlns:d="DAV:">${names
			.map(
				(name) =>
					`<d:response><d:href>/remote.php/dav/files/admin/${name}/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>`,
			)
			.join('')}</d:multistatus>`;

		const first = await runListSearch(
			function () {
				return getFolders.call(this, 'page-');
			},
			{ replies: [listing, ...names.map(() => emptyListing)] },
		);
		const second = await runListSearch(
			function () {
				return getFolders.call(this, 'page-', String(first.result.paginationToken));
			},
			{ replies: [] },
		);

		expect(first.result.results).toHaveLength(50);
		expect(second.result.results).toHaveLength(10);
		expect(second.result.results[0].value).toBe('/page-50');
	});
});
