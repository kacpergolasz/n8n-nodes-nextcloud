/* eslint-disable @n8n/community-nodes/no-restricted-globals, @n8n/community-nodes/no-restricted-imports -- dev-only e2e harness, never published (package files: dist) */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { inject } from 'vitest';

import { authenticatedRawRequest } from './http';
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
		extension?: 'json' | 'xml' | 'ics' | 'bin';
		authHeader?: string;
		requireImage?: boolean;
	} = {},
): Promise<unknown> {
	const reply = await authenticatedRawRequest(
		nextcloudUrl,
		options.authHeader ?? AUTH_HEADER,
		method,
		path,
		options.body,
	);
	if (reply.status < 200 || reply.status >= 300) {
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
	compose('exec', '-T', 'nextcloud', 'sh', '-c', `printf '%s' '${xml}' > /var/www/html/${fileName}`);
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
		const folderTwo = await callJson<{ folders: NewsFolderLike[] }>(
			'POST',
			`${NEWS_API}/folders`,
			{ name: `E2E News Folder Two ${RUN_ID}` },
		);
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
			await record(
				'news',
				`item.${action}`,
				'POST',
				`${NEWS_API}/items/${itemIds[0]}/${action}`,
			);
		}
		for (const action of ['read', 'unread', 'star', 'unstar'] as const) {
			await record('news', `items.${action}`, 'POST', `${NEWS_API}/items/${action}/multiple`, {
				body: { itemIds: itemIds.slice(1, 3) },
			});
		}

		await record(
			'news',
			'feed.favicon',
			'GET',
			`${NEWS_API}/favicon/${feedUrlHash(feedOne.url)}`,
			{ extension: 'bin', requireImage: true },
		);

		await record('news', 'feed.delete', 'DELETE', `${NEWS_API}/feeds/${feedTwo.id}`);
		await record('news', 'folder.delete', 'DELETE', `${NEWS_API}/folders/${folderTwoId}`);
		await record('news', 'folder.rename', 'PUT', `${NEWS_API}/folders/${folderOneId}`, {
			body: { name: `E2E News Folder One renamed ${RUN_ID}` },
		});

		await callJson('DELETE', `${NEWS_API}/feeds/${feedOne.id}`);
		await callJson('DELETE', `${NEWS_API}/folders/${folderOneId}`);
	});
});
