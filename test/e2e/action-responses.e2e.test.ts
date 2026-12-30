/* eslint-disable @n8n/community-nodes/no-restricted-globals, @n8n/community-nodes/no-restricted-imports, no-console -- dev-only e2e harness, never published (package files: dist) */
import { writeFileSync } from 'node:fs';

import { inject } from 'vitest';

import { compose, occ } from './nextcloud';
import {
	ADMIN,
	appNode,
	chain,
	locator,
	type OAuth2Suite,
	type RunResult,
	runWorkflow,
	setupOAuth2Suite,
} from './oauth2';
import { parseEmpty } from '../../nodes/shared/apiResult';

/**
 * Live check of News and Files actions whose success reply carries no entity
 * (`[]`, `null`, `{}` or an OCS envelope with `data: []`), and of the Deck
 * writes whose reply the node discards (card reorder answers with the list of
 * reordered cards; the other card/stack/board writes answer with objects).
 *
 * Part 1 records what Nextcloud really answers for each action, straight over
 * HTTP, and checks every reply with the production `parseEmpty`. Part 2 runs
 * the same actions (plus Deck Card → Move) through the built nodes in n8n and
 * expects every one to succeed. Set E2E_EVIDENCE=<file> to save the raw replies
 * as JSON.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');
const runId = Date.now().toString(36);

const NEWS_API = '/index.php/apps/news/api/v1-3';
const DECK_API = '/index.php/apps/deck/api/v1.0';
const OCS_SHARES = '/ocs/v2.php/apps/files_sharing/api/v1/shares';
// .html: Nextcloud's rewrite rules route unknown extensions such as .xml to index.php (404).
const FEED_FILE = `e2e-feed-${runId}.html`;

const authHeader = `Basic ${Buffer.from(`${ADMIN.user}:${ADMIN.password}`).toString('base64')}`;

type RawReply = { method: string; path: string; status: number; body: unknown };

async function raw(method: string, path: string, body?: unknown): Promise<RawReply> {
	const response = await fetch(`${nextcloudUrl}${path}`, {
		method,
		headers: {
			Authorization: authHeader,
			'OCS-APIRequest': 'true',
			Accept: 'application/json',
			...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await response.text();
	let parsed: unknown = text;
	try {
		parsed = text === '' ? '' : JSON.parse(text);
	} catch {
		// keep the text: WebDAV replies are not JSON
	}
	return { method, path, status: response.status, body: parsed };
}

function rssFeed(title: string): string {
	const items = [1, 2, 3]
		.map(
			(n) =>
				`<item><title>Item ${n}</title><link>http://localhost/e2e/${runId}/${n}</link>` +
				`<guid>e2e-${runId}-${n}</guid><description>Item ${n}</description>` +
				`<pubDate>Sun, 20 Dec 2026 1${n}:00:00 GMT</pubDate></item>`,
		)
		.join('');
	return (
		`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${title}</title>` +
		`<link>http://localhost/</link><description>e2e</description>${items}</channel></rss>`
	);
}

/** Serves an RSS file from the Nextcloud web root so the News app can fetch it locally. */
function publishFeedFile(name: string, title: string): string {
	occ('config:system:set', 'allow_local_remote_servers', '--value=true', '--type=boolean');
	const xml = rssFeed(title).replace(/'/g, "'\\''");
	compose('exec', '-T', 'nextcloud', 'sh', '-c', `printf '%s' '${xml}' > /var/www/html/${name}`);
	return `http://localhost/${name}`;
}

type NewsFixture = { folderId: number; otherFolderId: number; feedId: number; itemIds: number[] };

async function createNewsFixture(label: string): Promise<NewsFixture> {
	const folder = await raw('POST', `${NEWS_API}/folders`, { name: `E2E ${label} A ${runId}` });
	const other = await raw('POST', `${NEWS_API}/folders`, { name: `E2E ${label} B ${runId}` });
	const folderId = (folder.body as { folders: Array<{ id: number }> }).folders[0].id;
	const otherFolderId = (other.body as { folders: Array<{ id: number }> }).folders[0].id;
	const feedUrl = publishFeedFile(`${label}-${FEED_FILE}`, `E2E ${label} feed ${runId}`);
	const feed = await raw('POST', `${NEWS_API}/feeds`, { url: feedUrl, folderId });
	if (feed.status !== 200) {
		throw new Error(`feed create failed: ${feed.status} ${JSON.stringify(feed.body)}`);
	}
	const feedId = (feed.body as { feeds: Array<{ id: number }> }).feeds[0].id;
	const items = await raw('GET', `${NEWS_API}/items?type=0&id=${feedId}&batchSize=-1&getRead=true`);
	const itemIds = (items.body as { items: Array<{ id: number }> }).items.map((item) => item.id);
	if (itemIds.length < 3) throw new Error(`expected 3 feed items, got ${itemIds.length}`);
	return { folderId, otherFolderId, feedId, itemIds };
}

async function createShareFixture(label: string): Promise<{ path: string; shareId: number }> {
	const path = `/E2E ${label} share ${runId}`;
	const mkcol = await fetch(
		`${nextcloudUrl}/remote.php/dav/files/${ADMIN.user}${encodeURI(path)}`,
		{ method: 'MKCOL', headers: { Authorization: authHeader } },
	);
	if (mkcol.status !== 201) throw new Error(`MKCOL failed: ${mkcol.status}`);
	const share = await raw('POST', `${OCS_SHARES}?format=json`, {
		path,
		shareType: 3,
		permissions: 1,
	});
	const shareId = Number((share.body as { ocs: { data: { id: string } } }).ocs.data.id);
	return { path, shareId };
}

type DeckFixture = {
	boardId: number;
	labelId: number;
	sourceStackId: number;
	destStackId: number;
	cardId: number;
};

/** Board with its default labels, two stacks and `cardCount` cards over raw REST. */
async function createDeckFixture(label: string, cardCount = 1): Promise<DeckFixture> {
	const board = await raw('POST', `${DECK_API}/boards`, {
		title: `E2E Deck ${label} ${runId}`,
		color: '0082c9',
	});
	if (board.status !== 200) {
		throw new Error(`Deck board create failed: ${board.status} ${JSON.stringify(board.body)}`);
	}
	const boardBody = board.body as { id: number; labels?: Array<{ id: number }> };
	const boardId = boardBody.id;
	let labelId = boardBody.labels?.[0]?.id;
	if (labelId === undefined) {
		const label = await raw('POST', `${DECK_API}/boards/${boardId}/labels`, {
			title: `E2E label ${label}`,
			color: '31CC7C',
		});
		if (label.status !== 200) {
			throw new Error(`Deck label create failed: ${label.status} ${JSON.stringify(label.body)}`);
		}
		labelId = (label.body as { id: number }).id;
	}

	const source = await raw('POST', `${DECK_API}/boards/${boardId}/stacks`, {
		title: `E2E source ${label}`,
		order: 0,
	});
	const dest = await raw('POST', `${DECK_API}/boards/${boardId}/stacks`, {
		title: `E2E dest ${label}`,
		order: 1,
	});
	if (source.status !== 200 || dest.status !== 200) {
		throw new Error(
			`Deck stack create failed: ${source.status}/${dest.status} ` +
				JSON.stringify([source.body, dest.body]),
		);
	}
	const sourceStackId = (source.body as { id: number }).id;
	const destStackId = (dest.body as { id: number }).id;

	const card = await raw('POST', `${DECK_API}/boards/${boardId}/stacks/${sourceStackId}/cards`, {
		title: `E2E card ${label} ${runId}`,
		type: 'plain',
		order: 0,
	});
	if (card.status !== 200) {
		throw new Error(`Deck card create failed: ${card.status} ${JSON.stringify(card.body)}`);
	}
	const cardId = (card.body as { id: number }).id;

	for (let index = 1; index < cardCount; index++) {
		const extra = await raw('POST', `${DECK_API}/boards/${boardId}/stacks/${destStackId}/cards`, {
			title: `E2E card ${label} ${index} ${runId}`,
			type: 'plain',
			order: index - 1,
		});
		if (extra.status !== 200) {
			throw new Error(`Deck card create failed: ${extra.status} ${JSON.stringify(extra.body)}`);
		}
	}

	return { boardId, labelId, sourceStackId, destStackId, cardId };
}

/**
 * Feed a recorded body to `parseEmpty` the way the production clients and
 * repositories do: an empty body becomes `undefined`, and the Files share
 * delete passes the OCS `data` rather than the whole envelope.
 */
function bodyForParseEmpty(action: string, reply: RawReply): unknown {
	const body = reply.body === '' ? undefined : reply.body;
	if (action === 'share delete') {
		return (body as { ocs?: { data?: unknown } } | undefined)?.ocs?.data;
	}
	return body;
}

describe('News, Files and Deck body-discarding actions (live n8n + Nextcloud)', () => {
	let suite: OAuth2Suite;

	beforeAll(async () => {
		suite = await setupOAuth2Suite(n8nUrl, nextcloudUrl, 'actions', runId);
	});

	describe('what Nextcloud answers on success (raw HTTP)', () => {
		const replies: Record<string, RawReply> = {};
		const createdDeckBoards: number[] = [];

		beforeAll(async () => {
			const news = await createNewsFixture('raw');
			const share = await createShareFixture('raw');
			const deck = await createDeckFixture('raw', 2);
			createdDeckBoards.push(deck.boardId);
			const [first, second, third] = news.itemIds;

			replies['folder rename'] = await raw('PUT', `${NEWS_API}/folders/${news.folderId}`, {
				name: `E2E raw renamed ${runId}`,
			});
			replies['feed rename'] = await raw('POST', `${NEWS_API}/feeds/${news.feedId}/rename`, {
				feedTitle: `E2E raw feed renamed ${runId}`,
			});
			replies['feed move'] = await raw('POST', `${NEWS_API}/feeds/${news.feedId}/move`, {
				folderId: news.otherFolderId,
			});
			replies['item read'] = await raw('POST', `${NEWS_API}/items/${first}/read`);
			replies['item star'] = await raw('POST', `${NEWS_API}/items/${first}/star`);
			replies['items read multiple'] = await raw('POST', `${NEWS_API}/items/read/multiple`, {
				itemIds: [second, third],
			});
			replies['feed mark read'] = await raw('POST', `${NEWS_API}/feeds/${news.feedId}/read`, {
				newestItemId: Math.max(...news.itemIds),
			});
			replies['feed delete'] = await raw('DELETE', `${NEWS_API}/feeds/${news.feedId}`);
			replies['folder delete'] = await raw('DELETE', `${NEWS_API}/folders/${news.folderId}`);
			await raw('DELETE', `${NEWS_API}/folders/${news.otherFolderId}`);
			replies['share delete'] = await raw('DELETE', `${OCS_SHARES}/${share.shareId}?format=json`);

			const deckCard = `${DECK_API}/boards/${deck.boardId}/stacks/${deck.destStackId}/cards/${deck.cardId}`;
			replies['deck card reorder'] = await raw('PUT', `${deckCard}/reorder`, {
				order: 0,
				stackId: deck.destStackId,
			});
			replies['deck card archive'] = await raw('PUT', `${deckCard}/archive`);
			replies['deck card unarchive'] = await raw('PUT', `${deckCard}/unarchive`);
			replies['deck card assign label'] = await raw('PUT', `${deckCard}/assignLabel`, {
				labelId: deck.labelId,
			});
			replies['deck card remove label'] = await raw('PUT', `${deckCard}/removeLabel`, {
				labelId: deck.labelId,
			});
			replies['deck card assign user'] = await raw('PUT', `${deckCard}/assignUser`, {
				userId: ADMIN.user,
			});
			replies['deck card unassign user'] = await raw('PUT', `${deckCard}/unassignUser`, {
				userId: ADMIN.user,
			});
			replies['deck card delete'] = await raw('DELETE', deckCard);
			replies['deck stack delete'] = await raw(
				'DELETE',
				`${DECK_API}/boards/${deck.boardId}/stacks/${deck.sourceStackId}`,
			);
			replies['deck board clone'] = await raw(
				'POST',
				`${DECK_API}/boards/${deck.boardId}/clone`,
				{},
			);
			const clonedId = (replies['deck board clone'].body as { id?: number } | null)?.id;
			if (typeof clonedId === 'number') createdDeckBoards.push(clonedId);
			replies['deck board delete'] = await raw('DELETE', `${DECK_API}/boards/${deck.boardId}`);
			replies['deck board undo delete'] = await raw(
				'POST',
				`${DECK_API}/boards/${deck.boardId}/undo_delete`,
			);

			if (process.env.E2E_EVIDENCE) {
				writeFileSync(process.env.E2E_EVIDENCE, JSON.stringify(replies, null, 2));
			}
		});

		afterAll(async () => {
			for (const boardId of createdDeckBoards) {
				await raw('DELETE', `${DECK_API}/boards/${boardId}`);
			}
		});

		it('should answer every action with a 2xx status', () => {
			const statuses = Object.fromEntries(Object.entries(replies).map(([k, r]) => [k, r.status]));
			for (const [action, status] of Object.entries(statuses)) {
				expect(status, action).toBeGreaterThanOrEqual(200);
				expect(status, action).toBeLessThan(300);
			}
		});

		it('should record the reply bodies', () => {
			const bodies = Object.fromEntries(Object.entries(replies).map(([k, r]) => [k, r.body]));
			console.log('Nextcloud action replies:', JSON.stringify(bodies, null, 2));
			expect(Object.keys(bodies)).toHaveLength(22);
		});

		it('should acknowledge every recorded reply with parseEmpty', () => {
			for (const [action, reply] of Object.entries(replies)) {
				const result = parseEmpty({
					success: true,
					response: bodyForParseEmpty(action, reply),
				});
				expect(result.success, action).toBe(true);
			}
		});

		it('should record the Deck reorder reply as a non-empty list of cards', () => {
			const body = replies['deck card reorder'].body;
			expect(Array.isArray(body)).toBe(true);
			expect((body as unknown[]).length).toBeGreaterThan(0);
		});
	});

	describe('the same actions through the n8n nodes (Basic Auth)', () => {
		let result: RunResult;
		let share: { path: string; shareId: number };
		let deck: DeckFixture;
		const renamedFolder = `E2E node renamed ${runId}`;

		beforeAll(async () => {
			const news = await createNewsFixture('node');
			share = await createShareFixture('node');
			deck = await createDeckFixture('node');
			const [first, second, third] = news.itemIds;
			const NEWS = 'CUSTOM.nextcloudNews';
			const step = (
				name: string,
				type: string,
				parameters: Record<string, unknown>,
				index: number,
			) => ({
				...appNode(name, type, 'basicAuth', suite.basic, parameters, 220 * (index + 1)),
				onError: 'continueRegularOutput',
			});

			const { workflow, path } = chain('action-replies', [
				step(
					'Folder rename',
					NEWS,
					{
						resource: 'folder',
						operation: 'rename',
						folder: locator(String(news.folderId)),
						name: renamedFolder,
					},
					0,
				),
				step(
					'Feed rename',
					NEWS,
					{
						resource: 'feed',
						operation: 'rename',
						feed: locator(String(news.feedId)),
						feedTitle: `E2E node feed renamed ${runId}`,
					},
					1,
				),
				step(
					'Feed move',
					NEWS,
					{
						resource: 'feed',
						operation: 'move',
						feed: locator(String(news.feedId)),
						folder: locator(String(news.otherFolderId)),
					},
					2,
				),
				step(
					'Item mark read',
					NEWS,
					{
						resource: 'item',
						operation: 'markRead',
						itemId: String(first),
					},
					3,
				),
				step(
					'Item star',
					NEWS,
					{
						resource: 'item',
						operation: 'star',
						itemId: String(first),
					},
					4,
				),
				step(
					'Items mark read many',
					NEWS,
					{
						resource: 'item',
						operation: 'markReadMultiple',
						itemIds: `${second},${third}`,
					},
					5,
				),
				step(
					'Feed mark read',
					NEWS,
					{
						resource: 'feed',
						operation: 'markRead',
						feed: locator(String(news.feedId)),
						newestItemId: Math.max(...news.itemIds),
					},
					6,
				),
				step(
					'Feed delete',
					NEWS,
					{
						resource: 'feed',
						operation: 'delete',
						feed: locator(String(news.feedId)),
					},
					7,
				),
				step(
					'Folder delete',
					NEWS,
					{
						resource: 'folder',
						operation: 'delete',
						folder: locator(String(news.otherFolderId)),
					},
					8,
				),
				step(
					'Share delete',
					'CUSTOM.nextcloudFiles',
					{
						resource: 'share',
						operation: 'delete',
						shareId: String(share.shareId),
					},
					9,
				),
				step(
					'Card move',
					'CUSTOM.nextcloudDeck',
					{
						resource: 'card',
						operation: 'move',
						board: locator(String(deck.boardId)),
						cardId: String(deck.cardId),
						toStack: locator(String(deck.destStackId)),
						order: 0,
					},
					10,
				),
			]);
			result = await runWorkflow(suite, n8nUrl, workflow, path);
			await raw('DELETE', `${NEWS_API}/folders/${news.folderId}`);
		});

		afterAll(async () => {
			await raw('DELETE', `${DECK_API}/boards/${deck.boardId}`);
		});

		it.each([
			'Folder rename',
			'Feed rename',
			'Feed move',
			'Item mark read',
			'Item star',
			'Items mark read many',
			'Feed mark read',
			'Feed delete',
			'Folder delete',
			'Share delete',
			'Card move',
		])('should succeed on %s', (node) => {
			const [item] = result.out[node] ?? [];
			expect(item, `${node} produced no output`).toBeDefined();
			expect(item.error, `${node}: ${JSON.stringify(item.error)}`).toBeUndefined();
		});

		it('should have deleted the share on the server', async () => {
			const reply = await raw('GET', `${OCS_SHARES}/${share.shareId}?format=json`);
			expect(reply.status).toBe(404);
		});

		it('should report Card move as moved', () => {
			expect(result.out['Card move']?.[0]).toMatchObject({
				id: String(deck.cardId),
				stackId: String(deck.destStackId),
				order: 0,
				moved: true,
			});
		});

		it('should have moved the card on the server', async () => {
			const reply = await raw(
				'GET',
				`${DECK_API}/boards/${deck.boardId}/stacks/${deck.destStackId}/cards/${deck.cardId}`,
			);
			expect(reply.status).toBe(200);
			expect((reply.body as { stackId: number }).stackId).toBe(deck.destStackId);
		});
	});
});
