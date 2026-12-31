import { createHash } from 'node:crypto';

import { loadReply, runExecute, runListSearch } from '../../shared/test/executeHarness';
import { getFeeds } from '../listSearch/getFeeds';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudNews } from '../NextcloudNews.node';

const API = 'https://cloud.example.com/index.php/apps/news/api/v1-3';
const JSON_HEADERS = {
	'OCS-APIRequest': 'true',
	Accept: 'application/json',
	'Content-Type': 'application/json',
};

interface FolderFixture {
	id: number;
	name: string;
	opened?: boolean;
	feeds?: unknown[];
}

interface FeedFixture {
	id: number;
	url: string;
	title: string;
	faviconLink?: string | null;
	added?: number | null;
	folderId?: number | null;
	unreadCount?: number | null;
	ordering?: number | null;
	link?: string | null;
	pinned?: boolean;
	updateErrorCount?: number | null;
	lastUpdateError?: string | null;
	nextUpdateTime?: number | null;
}

interface ItemFixture {
	id: number;
	title?: string | null;
	body?: string | null;
	guid?: string;
	feedId?: number;
}

interface RecordedRequest {
	credentialName: string;
	method: string;
	url: string;
	headers?: Record<string, unknown>;
	body?: unknown;
	options: { json?: boolean; encoding?: string };
}

function locator(value: string | number) {
	return { mode: 'id', value: String(value) };
}

function emptyLocator() {
	return { mode: 'list', value: '' };
}

function expectRequest(
	request: RecordedRequest,
	expected: { method: string; url: string; body?: unknown; headers?: Record<string, unknown> },
) {
	expect(request.credentialName).toBe('nextcloudApi');
	expect(request.method).toBe(expected.method);
	expect(request.url).toBe(expected.url);
	expect(request.headers).toEqual(expected.headers ?? JSON_HEADERS);
	if (expected.body === undefined) {
		expect(request.body).toBeUndefined();
	} else {
		expect(request.body).toEqual(expected.body);
	}
}

function urlHash(url: string): string {
	return createHash('md5').update(url, 'utf8').digest('hex');
}

const folderCreateRaw = loadReply('news', 'folder.create') as { folders: FolderFixture[] };
const foldersListRaw = loadReply('news', 'folders.list') as { folders: FolderFixture[] };
const folderRenameRaw = loadReply('news', 'folder.rename') as unknown;
const folderDeleteRaw = loadReply('news', 'folder.delete') as unknown;
const feedCreateRaw = loadReply('news', 'feed.create') as { feeds: FeedFixture[] };
const feedsListRaw = loadReply('news', 'feeds.list') as { feeds: FeedFixture[] };
const feedRenameRaw = loadReply('news', 'feed.rename') as unknown;
const feedMoveRaw = loadReply('news', 'feed.move') as unknown;
const feedReadRaw = loadReply('news', 'feed.read') as unknown;
const feedDeleteRaw = loadReply('news', 'feed.delete') as unknown;
const feedFaviconRaw = loadReply('news', 'feed.favicon') as Buffer;
const itemsFullRaw = loadReply('news', 'items.list.full') as { items: ItemFixture[] };
const itemsShortRaw = loadReply('news', 'items.list.short') as { items: ItemFixture[] };
const itemReplies = {
	read: loadReply('news', 'item.read') as unknown,
	unread: loadReply('news', 'item.unread') as unknown,
	star: loadReply('news', 'item.star') as unknown,
	unstar: loadReply('news', 'item.unstar') as unknown,
};
const itemsReplies = {
	read: loadReply('news', 'items.read') as unknown,
	unread: loadReply('news', 'items.unread') as unknown,
	star: loadReply('news', 'items.star') as unknown,
	unstar: loadReply('news', 'items.unstar') as unknown,
};

// Expected entities come from the recorded replies, not from the production schemas, so a
// schema that drops or rewrites a field fails. Only the keys named here are not output.
function without<T extends object>(row: T, ...keys: string[]): T {
	return Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key))) as T;
}
const expectedFolder = (row: FolderFixture) => without(row, 'opened', 'feeds');
const expectedFeed = (row: FeedFixture) => without(row, 'items', 'maxUnreadAge');

const folderCreate = expectedFolder(folderCreateRaw.folders[0]);
const foldersList = foldersListRaw.folders.map(expectedFolder);
const folderOne = foldersList.find((folder) => folder.id === folderCreate.id) ?? foldersList[0];
const folderTwo = foldersList.find((folder) => folder.id !== folderOne.id) ?? foldersList[1];

const feedCreate = expectedFeed(feedCreateRaw.feeds[0]);
const feedsList = feedsListRaw.feeds.map(expectedFeed);
const feedOne = feedsList.find((feed) => feed.id === feedCreate.id) ?? feedsList[0];
const feedTwo = feedsList.find((feed) => feed.id !== feedOne.id) ?? feedsList[1];

const itemsFull = itemsFullRaw.items;
const itemsShort = itemsShortRaw.items;
const itemOne = itemsFull[0];
const itemTwo = itemsFull[1];
const itemThree = itemsFull[2] ?? itemTwo;

function expectedOutput(items: Array<{ json: unknown; pairedItem?: unknown }>) {
	return items.map((item) => ({ json: item.json, pairedItem: item.pairedItem }));
}

describe('NextcloudNews operations through execute', () => {
	const node = new NextcloudNews();

	it('folder create posts a name per item and returns the parsed folder', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'create',
						name: 'Folder Zero',
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'create',
						name: 'Folder One',
					},
				},
			],
			replies: [folderCreateRaw, folderCreateRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/folders`,
			body: { name: 'Folder Zero' },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/folders`,
			body: { name: 'Folder One' },
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: folderCreate, pairedItem: { item: 0 } },
			{ json: folderCreate, pairedItem: { item: 1 } },
		]);
	});

	it('folder get many slices per item limit and repeats pairedItem per row', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{ params: { resource: 'folder', operation: 'getAll', returnAll: true, limit: 1 } },
				{ params: { resource: 'folder', operation: 'getAll', returnAll: false, limit: 1 } },
				{ params: { resource: 'folder', operation: 'getAll', returnAll: false, limit: 2 } },
			],
			replies: [foldersListRaw, foldersListRaw, foldersListRaw],
		});

		expect(requests).toHaveLength(3);
		for (const request of requests) {
			expectRequest(request, { method: 'GET', url: `${API}/folders` });
		}
		expect(output[0]).toEqual([
			...foldersList.map((folder) => ({ json: folder, pairedItem: { item: 0 } })),
			{ json: foldersList[0], pairedItem: { item: 1 } },
			...foldersList.slice(0, 2).map((folder) => ({ json: folder, pairedItem: { item: 2 } })),
		]);
	});

	it('folder rename puts the new name and falls back on null or [] replies', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'rename',
						folder: locator(folderOne.id),
						name: 'Renamed Folder Zero',
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'rename',
						folder: locator(folderTwo.id),
						name: 'Renamed Folder One',
					},
				},
			],
			replies: [folderRenameRaw, null],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'PUT',
			url: `${API}/folders/${folderOne.id}`,
			body: { name: 'Renamed Folder Zero' },
		});
		expectRequest(requests[1], {
			method: 'PUT',
			url: `${API}/folders/${folderTwo.id}`,
			body: { name: 'Renamed Folder One' },
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: { id: folderOne.id, name: 'Renamed Folder Zero' }, pairedItem: { item: 0 } },
			{ json: { id: folderTwo.id, name: 'Renamed Folder One' }, pairedItem: { item: 1 } },
		]);
	});

	it('folder delete sends DELETE per folder and returns numeric ids', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'delete',
						folder: locator(folderOne.id),
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'delete',
						folder: locator(folderTwo.id),
					},
				},
			],
			replies: [folderDeleteRaw, folderDeleteRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], { method: 'DELETE', url: `${API}/folders/${folderOne.id}` });
		expectRequest(requests[1], { method: 'DELETE', url: `${API}/folders/${folderTwo.id}` });
		expect(output[0]).toEqual([
			{ json: { id: folderOne.id, deleted: true }, pairedItem: { item: 0 } },
			{ json: { id: folderTwo.id, deleted: true }, pairedItem: { item: 1 } },
		]);
	});

	it('feed create posts url and folder per item and returns the parsed feed', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'feed',
						operation: 'create',
						feedUrl: 'http://localhost/feed-one.html',
						folder: locator(folderOne.id),
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'create',
						feedUrl: '  http://localhost/feed-two.html  ',
						folder: emptyLocator(),
					},
				},
			],
			replies: [feedCreateRaw, feedCreateRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/feeds`,
			body: { url: 'http://localhost/feed-one.html', folderId: folderOne.id },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/feeds`,
			body: { url: 'http://localhost/feed-two.html', folderId: null },
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: feedCreate, pairedItem: { item: 0 } },
			{ json: feedCreate, pairedItem: { item: 1 } },
		]);
	});

	it('feed get many filters by folder and slices per item limit', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'feed',
						operation: 'getAll',
						returnAll: false,
						limit: 5,
						folderFilter: locator(folderOne.id),
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'getAll',
						returnAll: true,
						limit: 1,
						folderFilter: emptyLocator(),
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'getAll',
						returnAll: false,
						limit: 5,
						folderFilter: locator(folderTwo.id),
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'getAll',
						returnAll: false,
						limit: 1,
						folderFilter: emptyLocator(),
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'getAll',
						returnAll: false,
						limit: 1,
						// folderTwo's feed is not the first row, so limiting before filtering drops it.
						folderFilter: locator(folderTwo.id),
					},
				},
			],
			replies: [feedsListRaw, feedsListRaw, feedsListRaw, feedsListRaw, feedsListRaw],
		});

		expect(requests).toHaveLength(5);
		for (const request of requests) {
			expectRequest(request, { method: 'GET', url: `${API}/feeds` });
		}
		const folderOneFeeds = feedsList.filter((feed) => feed.folderId === folderOne.id);
		const folderTwoFeeds = feedsList.filter((feed) => feed.folderId === folderTwo.id);
		expect(output[0]).toEqual([
			...folderOneFeeds.map((feed) => ({ json: feed, pairedItem: { item: 0 } })),
			...feedsList.map((feed) => ({ json: feed, pairedItem: { item: 1 } })),
			...folderTwoFeeds.map((feed) => ({ json: feed, pairedItem: { item: 2 } })),
			...feedsList.slice(0, 1).map((feed) => ({ json: feed, pairedItem: { item: 3 } })),
			...folderTwoFeeds.slice(0, 1).map((feed) => ({ json: feed, pairedItem: { item: 4 } })),
		]);
	});

	it('feed delete sends DELETE per feed and returns numeric ids', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: { resource: 'feed', operation: 'delete', feed: locator(feedOne.id) },
				},
				{
					params: { resource: 'feed', operation: 'delete', feed: locator(feedTwo.id) },
				},
			],
			replies: [feedDeleteRaw, feedDeleteRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], { method: 'DELETE', url: `${API}/feeds/${feedOne.id}` });
		expectRequest(requests[1], { method: 'DELETE', url: `${API}/feeds/${feedTwo.id}` });
		expect(output[0]).toEqual([
			{ json: { id: feedOne.id, deleted: true }, pairedItem: { item: 0 } },
			{ json: { id: feedTwo.id, deleted: true }, pairedItem: { item: 1 } },
		]);
	});

	it('feed move posts folderId per item and returns the folderId', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'feed',
						operation: 'move',
						feed: locator(feedOne.id),
						folder: locator(folderOne.id),
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'move',
						feed: locator(feedTwo.id),
						folder: emptyLocator(),
					},
				},
			],
			replies: [feedMoveRaw, feedMoveRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/feeds/${feedOne.id}/move`,
			body: { folderId: folderOne.id },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/feeds/${feedTwo.id}/move`,
			body: { folderId: null },
		});
		expect(output[0]).toEqual([
			{ json: { id: feedOne.id, folderId: folderOne.id, moved: true }, pairedItem: { item: 0 } },
			{ json: { id: feedTwo.id, folderId: null, moved: true }, pairedItem: { item: 1 } },
		]);
	});

	it('feed rename posts the new title per item', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'feed',
						operation: 'rename',
						feed: locator(feedOne.id),
						feedTitle: 'Renamed Feed Zero',
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'rename',
						feed: locator(feedTwo.id),
						feedTitle: 'Renamed Feed One',
					},
				},
			],
			replies: [feedRenameRaw, feedRenameRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/feeds/${feedOne.id}/rename`,
			body: { feedTitle: 'Renamed Feed Zero' },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/feeds/${feedTwo.id}/rename`,
			body: { feedTitle: 'Renamed Feed One' },
		});
		expect(output[0]).toEqual([
			{
				json: { id: feedOne.id, title: 'Renamed Feed Zero', renamed: true },
				pairedItem: { item: 0 },
			},
			{
				json: { id: feedTwo.id, title: 'Renamed Feed One', renamed: true },
				pairedItem: { item: 1 },
			},
		]);
	});

	it('feed mark read posts newestItemId per item', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'feed',
						operation: 'markRead',
						feed: locator(feedOne.id),
						newestItemId: itemOne.id,
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'markRead',
						feed: locator(feedTwo.id),
						newestItemId: itemThree.id,
					},
				},
			],
			replies: [feedReadRaw, feedReadRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/feeds/${feedOne.id}/read`,
			body: { newestItemId: itemOne.id },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/feeds/${feedTwo.id}/read`,
			body: { newestItemId: itemThree.id },
		});
		expect(output[0]).toEqual([
			{
				json: { id: feedOne.id, newestItemId: itemOne.id, markedRead: true },
				pairedItem: { item: 0 },
			},
			{
				json: { id: feedTwo.id, newestItemId: itemThree.id, markedRead: true },
				pairedItem: { item: 1 },
			},
		]);
	});

	it('feed favicon loads feeds then downloads the favicon with binary options', async () => {
		// The recorded favicon is a PNG; a JPEG signature checks that the type follows the bytes.
		const jpegFavicon = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
		const { output, requests, binaryCalls } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'feed',
						operation: 'favicon',
						feed: locator(feedOne.id),
						binaryPropertyName: 'data',
					},
				},
				{
					params: {
						resource: 'feed',
						operation: 'favicon',
						feed: locator(feedTwo.id),
						binaryPropertyName: 'icon',
					},
				},
			],
			replies: [feedsListRaw, feedFaviconRaw, feedsListRaw, jpegFavicon],
		});

		const hashOne = urlHash(feedOne.url);
		const hashTwo = urlHash(feedTwo.url);
		expect(requests).toHaveLength(4);
		expectRequest(requests[0], { method: 'GET', url: `${API}/feeds` });
		expectRequest(requests[1], {
			method: 'GET',
			url: `${API}/favicon/${hashOne}`,
			headers: { 'OCS-APIRequest': 'true', Accept: '*/*' },
		});
		expect(requests[1].options.json).toBe(false);
		expect(requests[1].options.encoding).toBe('arraybuffer');
		expectRequest(requests[2], { method: 'GET', url: `${API}/feeds` });
		expectRequest(requests[3], {
			method: 'GET',
			url: `${API}/favicon/${hashTwo}`,
			headers: { 'OCS-APIRequest': 'true', Accept: '*/*' },
		});
		expect(requests[3].options.json).toBe(false);
		expect(requests[3].options.encoding).toBe('arraybuffer');

		expect(binaryCalls).toEqual([
			{
				fileName: `favicon-${feedOne.id}.png`,
				mimeType: 'image/png',
				buffer: feedFaviconRaw,
			},
			{
				fileName: `favicon-${feedTwo.id}.jpg`,
				mimeType: 'image/jpeg',
				buffer: jpegFavicon,
			},
		]);
		expect(output[0][0].json).toEqual({
			feedId: feedOne.id,
			feedUrl: feedOne.url,
			faviconHash: hashOne,
			fileName: `favicon-${feedOne.id}.png`,
		});
		expect(output[0][0].pairedItem).toEqual({ item: 0 });
		expect(output[0][0].binary).toMatchObject({
			data: {
				data: feedFaviconRaw.toString('base64'),
				fileName: `favicon-${feedOne.id}.png`,
				mimeType: 'image/png',
				fileSize: String(feedFaviconRaw.length),
				bytes: feedFaviconRaw.length,
			},
		});
		expect(output[0][1].json).toEqual({
			feedId: feedTwo.id,
			feedUrl: feedTwo.url,
			faviconHash: hashTwo,
			fileName: `favicon-${feedTwo.id}.jpg`,
		});
		expect(output[0][1].pairedItem).toEqual({ item: 1 });
		expect(output[0][1].binary).toMatchObject({
			icon: {
				data: jpegFavicon.toString('base64'),
				fileName: `favicon-${feedTwo.id}.jpg`,
				mimeType: 'image/jpeg',
			},
		});
	});

	it('item get many sends query params in fixed order for every scope', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'item',
						operation: 'getAll',
						limit: 3,
						offset: 0,
						folderFilter: emptyLocator(),
						feedFilter: locator(feedOne.id),
						starredOnly: false,
						unreadOnly: false,
						oldestFirst: false,
					},
				},
				{
					params: {
						resource: 'item',
						operation: 'getAll',
						limit: 10,
						offset: 43,
						folderFilter: locator(folderOne.id),
						feedFilter: emptyLocator(),
						starredOnly: false,
						unreadOnly: true,
						oldestFirst: false,
					},
				},
				{
					params: {
						resource: 'item',
						operation: 'getAll',
						limit: 50,
						offset: 0,
						folderFilter: emptyLocator(),
						feedFilter: emptyLocator(),
						starredOnly: true,
						unreadOnly: false,
						oldestFirst: true,
					},
				},
				{
					params: {
						resource: 'item',
						operation: 'getAll',
						limit: 50,
						offset: 0,
						folderFilter: emptyLocator(),
						feedFilter: emptyLocator(),
						starredOnly: false,
						unreadOnly: false,
						oldestFirst: false,
					},
				},
			],
			replies: [itemsFullRaw, itemsShortRaw, itemsShortRaw, itemsShortRaw],
		});

		expect(requests).toHaveLength(4);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${API}/items?batchSize=3&offset=0&type=0&id=${feedOne.id}&getRead=true&oldestFirst=false`,
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: `${API}/items?batchSize=10&offset=43&type=1&id=${folderOne.id}&getRead=false&oldestFirst=false`,
		});
		expectRequest(requests[2], {
			method: 'GET',
			url: `${API}/items?batchSize=50&offset=0&type=2&id=0&getRead=true&oldestFirst=true`,
		});
		expectRequest(requests[3], {
			method: 'GET',
			url: `${API}/items?batchSize=50&offset=0&type=3&id=0&getRead=true&oldestFirst=false`,
		});

		expect(output[0]).toEqual([
			{
				json: {
					items: itemsFull,
					nextOffset: Math.min(...itemsFull.map((item) => item.id)),
				},
				pairedItem: { item: 0 },
			},
			{
				json: { items: itemsShort, nextOffset: null },
				pairedItem: { item: 1 },
			},
			{
				json: { items: itemsShort, nextOffset: null },
				pairedItem: { item: 2 },
			},
			{
				json: { items: itemsShort, nextOffset: null },
				pairedItem: { item: 3 },
			},
		]);
	});

	it.each([
		['markRead', 'read'],
		['markUnread', 'unread'],
		['star', 'star'],
		['unstar', 'unstar'],
	] as const)('item %s posts the action for each item', async (operation, action) => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: { resource: 'item', operation, itemId: itemOne.id },
				},
				{
					params: { resource: 'item', operation, itemId: itemTwo.id },
				},
			],
			replies: [itemReplies[action], itemReplies[action]],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/items/${itemOne.id}/${action}`,
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/items/${itemTwo.id}/${action}`,
		});
		expect(output[0]).toEqual([
			{ json: { id: itemOne.id, action, success: true }, pairedItem: { item: 0 } },
			{ json: { id: itemTwo.id, action, success: true }, pairedItem: { item: 1 } },
		]);
	});

	it.each([
		['markReadMultiple', 'read'],
		['markUnreadMultiple', 'unread'],
		['starMultiple', 'star'],
		['unstarMultiple', 'unstar'],
	] as const)('item %s posts itemIds to the multiple route', async (operation, action) => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'item',
						operation,
						itemIds: `${itemOne.id}, ${itemTwo.id}`,
					},
				},
				{
					params: {
						resource: 'item',
						operation,
						itemIds: `[${itemTwo.id}, ${itemThree.id}]`,
					},
				},
			],
			replies: [itemsReplies[action], itemsReplies[action]],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/items/${action}/multiple`,
			body: { itemIds: [itemOne.id, itemTwo.id] },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/items/${action}/multiple`,
			body: { itemIds: [itemTwo.id, itemThree.id] },
		});
		expect(output[0]).toEqual([
			{
				json: { itemIds: [itemOne.id, itemTwo.id], action, success: true },
				pairedItem: { item: 0 },
			},
			{
				json: { itemIds: [itemTwo.id, itemThree.id], action, success: true },
				pairedItem: { item: 1 },
			},
		]);
	});

	// TODO(#123): unskip when #123 is fixed — Oldest First paging uses the lowest item id as nextOffset, repeating items. Assert the highest id.
	it.skip('item get many oldest first advances nextOffset to the highest id (#123)', async () => {
		const { output } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'item',
						operation: 'getAll',
						limit: 3,
						offset: 0,
						folderFilter: emptyLocator(),
						feedFilter: locator(feedOne.id),
						starredOnly: false,
						unreadOnly: false,
						oldestFirst: true,
					},
				},
			],
			replies: [itemsFullRaw],
		});

		expect(output[0][0].json.nextOffset).toBe(Math.max(...itemsFull.map((item) => item.id)));
	});
});

describe('NextcloudNews pickers through listSearch', () => {
	it('getFolders lists folders with string values', async () => {
		const { result, requests } = await runListSearch(getFolders, {
			replies: [foldersListRaw],
			currentParams: {},
		});

		expect(requests).toHaveLength(1);
		expectRequest(requests[0], { method: 'GET', url: `${API}/folders` });
		expect(result).toEqual({
			results: foldersList.map((folder) => ({
				name: folder.name,
				value: String(folder.id),
			})),
		});
	});

	it('getFolders narrows by the typed text, ignoring case and surrounding spaces', async () => {
		const { result } = await runListSearch(getFolders, {
			replies: [foldersListRaw],
			currentParams: {},
			filter: '  folder one ',
		});

		const expected = foldersList
			.filter((folder) => folder.name.toLowerCase().includes('folder one'))
			.map((folder) => ({ name: folder.name, value: String(folder.id) }));
		expect(expected.length).toBeGreaterThanOrEqual(1);
		expect(result).toEqual({ results: expected });
	});

	it('getFolders returns no results when the typed text matches nothing', async () => {
		const { result } = await runListSearch(getFolders, {
			replies: [foldersListRaw],
			currentParams: {},
			filter: 'no-such-folder',
		});

		expect(result).toEqual({ results: [] });
	});

	it('getFolders keeps every folder when the filter is empty', async () => {
		const { result } = await runListSearch(getFolders, {
			replies: [foldersListRaw],
			currentParams: {},
			filter: '',
		});

		expect(result).toEqual({
			results: foldersList.map((folder) => ({ name: folder.name, value: String(folder.id) })),
		});
	});

	it('getFeeds lists all feeds with string values', async () => {
		const { result, requests } = await runListSearch(getFeeds, {
			replies: [feedsListRaw],
			currentParams: {},
		});

		expect(requests).toHaveLength(1);
		expectRequest(requests[0], { method: 'GET', url: `${API}/feeds` });
		expect(result).toEqual({
			results: feedsList.map((feed) => ({
				name: feed.title,
				value: String(feed.id),
			})),
		});
	});

	it('getFeeds filters by the current folderFilter locator', async () => {
		const { result, requests } = await runListSearch(getFeeds, {
			replies: [feedsListRaw],
			currentParams: { folderFilter: locator(folderOne.id) },
		});

		expect(requests).toHaveLength(1);
		expectRequest(requests[0], { method: 'GET', url: `${API}/feeds` });
		expect(result).toEqual({
			results: feedsList
				.filter((feed) => feed.folderId === folderOne.id)
				.map((feed) => ({
					name: feed.title,
					value: String(feed.id),
				})),
		});
	});

	it('getFeeds narrows by the typed text, ignoring case and surrounding spaces', async () => {
		const { result } = await runListSearch(getFeeds, {
			replies: [feedsListRaw],
			currentParams: {},
			filter: '  FEED two ',
		});

		const expected = feedsList
			.filter((feed) => feed.title.toLowerCase().includes('feed two'))
			.map((feed) => ({ name: feed.title, value: String(feed.id) }));
		expect(expected.length).toBeGreaterThanOrEqual(1);
		expect(result).toEqual({ results: expected });
	});

	it('getFeeds returns no results when the typed text matches nothing', async () => {
		const { result } = await runListSearch(getFeeds, {
			replies: [feedsListRaw],
			currentParams: {},
			filter: 'no-such-feed',
		});

		expect(result).toEqual({ results: [] });
	});

	it('getFeeds keeps every feed when the filter is empty', async () => {
		const { result } = await runListSearch(getFeeds, {
			replies: [feedsListRaw],
			currentParams: {},
			filter: '   ',
		});

		expect(result).toEqual({
			results: feedsList.map((feed) => ({ name: feed.title, value: String(feed.id) })),
		});
	});

	it('getFeeds combines the selected folder with the typed text', async () => {
		const [inFolder] = feedsList;
		// Same folder, other name: only the typed text can leave it out.
		const otherName = { ...inFolder, id: 999, title: 'Unrelated' };
		const { result } = await runListSearch(getFeeds, {
			replies: [{ ...feedsListRaw, feeds: [...feedsListRaw.feeds, otherName] }],
			currentParams: { folderFilter: locator(folderOne.id) },
			// Matches both recorded feeds: only the folder can leave the second one out.
			filter: 'e2e news feed',
		});

		expect(result).toEqual({ results: [{ name: inFolder.title, value: String(inFolder.id) }] });
	});

	it('getFeeds names a feed without a title by its url', async () => {
		const untitled = { ...feedsListRaw.feeds[0], title: '' };
		const { result } = await runListSearch(getFeeds, {
			replies: [{ ...feedsListRaw, feeds: [untitled] }],
			currentParams: {},
		});

		expect(result).toEqual({ results: [{ name: untitled.url, value: String(untitled.id) }] });
	});
});
