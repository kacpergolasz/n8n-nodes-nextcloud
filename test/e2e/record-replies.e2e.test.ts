/* eslint-disable @n8n/community-nodes/no-restricted-globals, @n8n/community-nodes/no-restricted-imports -- dev-only e2e harness, never published (package files: dist) */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { inject } from 'vitest';

import { authenticatedRawRequest } from './http';
import { ensureApp } from './nextcloud';
import { ADMIN } from './oauth2';

/**
 * Records raw Nextcloud reply bodies for the operation tests' fake transport.
 * Runs only when RECORD_REPLIES=1, so the normal e2e suite is unchanged.
 *
 * Re-record: RECORD_REPLIES=1 npm run test:e2e -- record-replies
 */
const REPLIES_ROOT = fileURLToPath(new URL('../fixtures/replies/', import.meta.url));
const DECK_API = '/index.php/apps/deck/api/v1.0';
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
});
