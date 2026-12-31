import { loadReply, runExecute, runListSearch } from '../../shared/test/executeHarness';
import { getBoards } from '../listSearch/getBoards';
import { getStacks } from '../listSearch/getStacks';
import { NextcloudDeck } from '../NextcloudDeck.node';
import { deckBoardSchema } from '../repositories/DeckBoard.repository';
import { deckCardSchema } from '../repositories/DeckCard.repository';
import { deckStackSchema } from '../repositories/DeckStack.repository';

const API = 'https://cloud.example.com/index.php/apps/deck/api/v1.0';
const HEADERS = {
	'OCS-APIRequest': 'true',
	'Content-Type': 'application/json',
};

interface BoardFixture {
	id: number;
	title: string;
	color: string;
	archived: boolean;
	deletedAt?: number;
	labels?: unknown[];
	acl?: unknown[];
	users?: unknown[];
	permissions?: unknown;
	owner?: unknown;
	settings?: unknown;
	stacks?: unknown[];
	activeSessions?: unknown[];
	lastModified?: number;
	shared?: number;
	ETag?: string;
}

interface CardFixture {
	id: number;
	stackId: number;
	title: string;
	description?: string | null;
	duedate?: string | null;
	type?: string;
	order?: number;
	owner?: string | { primaryKey?: string; uid?: string; displayname?: string };
	archived?: boolean;
	done?: string | null;
	labels?: unknown;
	assignedUsers?: unknown;
	attachments?: unknown;
	attachmentCount?: number | null;
	commentsUnread?: number;
	commentsCount?: number;
	overdue?: number;
	createdAt?: number;
	lastModified?: number;
	deletedAt?: number;
	lastEditor?: string | null;
	ETag?: string;
}

interface StackFixture {
	id: number;
	title: string;
	boardId: number;
	order?: number;
	deletedAt?: number;
	lastModified?: number;
	ETag?: string;
	cards?: CardFixture[];
}

interface RecordedRequest {
	credentialName: string;
	method: string;
	url: string;
	headers?: Record<string, unknown>;
	body?: unknown;
}

function locator(value: string | number) {
	return { mode: 'id', value: String(value) };
}

function expectRequest(
	request: RecordedRequest,
	expected: { method: string; url: string; body?: unknown },
) {
	expect(request.credentialName).toBe('nextcloudApi');
	expect(request.method).toBe(expected.method);
	expect(request.url).toBe(expected.url);
	expect(request.headers).toEqual(HEADERS);
	if (expected.body === undefined) {
		expect(request.body).toBeUndefined();
	} else {
		expect(request.body).toEqual(expected.body);
	}
}

function ownerUid(card: CardFixture): string {
	if (typeof card.owner === 'string' && card.owner.trim()) {
		return card.owner.trim();
	}
	const owner = card.owner && typeof card.owner === 'object' ? card.owner : undefined;
	return owner?.uid?.trim() || owner?.primaryKey?.trim() || '';
}

const boardsList = loadReply('deck', 'boards.list') as BoardFixture[];
const boardsListEmpty = loadReply('deck', 'boards.list.empty') as BoardFixture[];
const boardCreate = loadReply('deck', 'board.create') as BoardFixture;
const boardGet = loadReply('deck', 'board.get') as BoardFixture;
const boardUpdateRaw = loadReply('deck', 'board.update') as BoardFixture;
const boardDelete = loadReply('deck', 'board.delete') as unknown;
const stacksList = loadReply('deck', 'stacks.list') as StackFixture[];
const stacksListEmpty = loadReply('deck', 'stacks.list.empty') as StackFixture[];
const stackCreate = loadReply('deck', 'stack.create') as StackFixture;
const cardCreate = loadReply('deck', 'card.create') as CardFixture;
const cardGet = loadReply('deck', 'card.get') as CardFixture;
const cardUpdateRaw = loadReply('deck', 'card.update') as CardFixture;
const cardDelete = loadReply('deck', 'card.delete') as unknown;
const cardReorder = loadReply('deck', 'card.reorder') as unknown;

const parsedBoardCreate = deckBoardSchema.parse(boardCreate);
const parsedBoardGet = deckBoardSchema.parse(boardGet);
const parsedBoardUpdate = deckBoardSchema.parse(boardUpdateRaw);
const parsedStacks = stacksList.map((stack) => deckStackSchema.parse(stack));
const parsedStackCreate = deckStackSchema.parse(stackCreate);
const parsedCardCreate = deckCardSchema.parse(cardCreate);
const parsedCardGet = deckCardSchema.parse(cardGet);
const parsedCardUpdate = deckCardSchema.parse(cardUpdateRaw);

const activeBoards = boardsList.filter((board) => !board.deletedAt);
const boardOne = activeBoards.find((board) => board.id === boardGet.id) ?? activeBoards[0];
const boardTwo = activeBoards.find((board) => board.id !== boardOne.id) ?? activeBoards[1];
const allCards = stacksList.flatMap((stack) => stack.cards ?? []);
const cardOne = allCards.find((card) => card.id === cardGet.id) ?? allCards[0];
const cardTwo = allCards.find((card) => card.id !== cardOne.id) ?? allCards[1];
const stackOne =
	stacksList.find((stack) => (stack.cards ?? []).some((card) => card.id === cardOne.id)) ??
	stacksList[0];
const stackTwo =
	stacksList.find((stack) => (stack.cards ?? []).some((card) => card.id === cardTwo.id)) ??
	stacksList[1];

function stackIdForCard(cardId: number): number {
	const stack = stacksList.find((candidate) =>
		(candidate.cards ?? []).some((card) => card.id === cardId),
	);
	if (!stack) throw new Error(`No stack contains card ${cardId}`);
	return stack.id;
}

function expectedOutput(items: Array<{ json: unknown; pairedItem?: unknown }>) {
	return items.map((item) => ({ json: item.json, pairedItem: item.pairedItem }));
}

/**
 * The `parsed*` expectations come from the production schemas, so a field a schema drops would
 * vanish from both sides. Compare the fields users rely on with the raw reply as well.
 */
function expectRawFields(json: unknown, raw: object, fields: string[]) {
	for (const field of fields) {
		expect(raw).toHaveProperty(field);
		expect(json).toHaveProperty(field, (raw as Record<string, unknown>)[field]);
	}
}

const BOARD_FIELDS = [
	'id',
	'title',
	'color',
	'owner',
	'archived',
	// `labels` waits for #172: a null `cardId` is parsed as 0.
	'acl',
	'permissions',
	'users',
	'deletedAt',
	'lastModified',
	'settings',
	'stacks',
	'activeSessions',
	'ETag',
];
const STACK_FIELDS = ['id', 'title', 'boardId', 'order', 'deletedAt', 'lastModified', 'ETag'];
const CARD_FIELDS = [
	'id',
	'title',
	'description',
	'stackId',
	'type',
	'order',
	'archived',
	'done',
	'duedate',
	'labels',
	'assignedUsers',
	'attachments',
	'attachmentCount',
	'commentsUnread',
	'commentsCount',
	'overdue',
	'createdAt',
	'lastModified',
	'deletedAt',
	'lastEditor',
	'ETag',
];

describe('NextcloudDeck operations through execute', () => {
	const node = new NextcloudDeck();

	it('board create sends two POST bodies and returns the parsed board', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'board',
						operation: 'create',
						title: 'Created Board Zero',
						hexColor: '#AABBCC',
					},
				},
				{
					params: {
						resource: 'board',
						operation: 'create',
						title: 'Created Board One',
						hexColor: '',
					},
				},
			],
			replies: [boardCreate, boardCreate],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/boards`,
			body: { title: 'Created Board Zero', color: 'aabbcc' },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/boards`,
			body: { title: 'Created Board One', color: '0082c9' },
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: parsedBoardCreate, pairedItem: { item: 0 } },
			{ json: parsedBoardCreate, pairedItem: { item: 1 } },
		]);
	});

	it('board get reads each item board id and pairs outputs', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: { resource: 'board', operation: 'get', board: locator(boardOne.id) },
				},
				{
					params: { resource: 'board', operation: 'get', board: locator(boardTwo.id) },
				},
			],
			replies: [boardGet, boardGet],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], { method: 'GET', url: `${API}/boards/${boardOne.id}` });
		expectRequest(requests[1], { method: 'GET', url: `${API}/boards/${boardTwo.id}` });
		expect(expectedOutput(output[0])).toEqual([
			{ json: parsedBoardGet, pairedItem: { item: 0 } },
			{ json: parsedBoardGet, pairedItem: { item: 1 } },
		]);
		expectRawFields(output[0][0].json, boardGet, BOARD_FIELDS);
	});

	it('board get many slices per item limit and repeats pairedItem per row', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: { resource: 'board', operation: 'getAll', returnAll: false, limit: 1 },
				},
				{
					params: { resource: 'board', operation: 'getAll', returnAll: true, limit: 1 },
				},
				{
					params: { resource: 'board', operation: 'getAll', returnAll: false, limit: 2 },
				},
			],
			replies: [boardsList, boardsList, boardsList],
		});

		expect(requests).toHaveLength(3);
		expectRequest(requests[2], { method: 'GET', url: `${API}/boards` });
		expectRequest(requests[0], { method: 'GET', url: `${API}/boards` });
		expectRequest(requests[1], { method: 'GET', url: `${API}/boards` });
		const parsedActiveBoards = activeBoards.map((board) => deckBoardSchema.parse(board));
		expect(output[0]).toEqual([
			{ json: parsedActiveBoards[0], pairedItem: { item: 0 } },
			...parsedActiveBoards.map((board) => ({ json: board, pairedItem: { item: 1 } })),
			...parsedActiveBoards.slice(0, 2).map((board) => ({ json: board, pairedItem: { item: 2 } })),
		]);
	});

	it('board update GETs the current board then PUTs title, color and archived', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'board',
						operation: 'update',
						board: locator(boardOne.id),
						title: 'Updated Board Zero',
						hexColor: '#112233',
						additionalFields: {},
					},
				},
				{
					params: {
						resource: 'board',
						operation: 'update',
						board: locator(boardTwo.id),
						title: 'Updated Board One',
						hexColor: '#FF0000',
						additionalFields: { archived: true },
					},
				},
				{
					params: {
						resource: 'board',
						operation: 'update',
						board: locator(boardOne.id),
						title: '',
						hexColor: '',
						additionalFields: {},
					},
				},
				{
					params: {
						resource: 'board',
						operation: 'update',
						board: locator(boardTwo.id),
						title: '',
						hexColor: '',
						additionalFields: { archived: false },
					},
				},
			],
			replies: [
				boardGet,
				boardUpdateRaw,
				boardGet,
				boardUpdateRaw,
				// The recorded board is not archived; override so "keep current" is observable.
				{ ...boardGet, archived: true },
				boardUpdateRaw,
				{ ...boardGet, archived: true },
				boardUpdateRaw,
			],
		});

		expect(requests).toHaveLength(8);
		expectRequest(requests[6], { method: 'GET', url: `${API}/boards/${boardTwo.id}` });
		expectRequest(requests[7], {
			method: 'PUT',
			url: `${API}/boards/${boardTwo.id}`,
			body: { title: boardGet.title, color: boardGet.color, archived: false },
		});
		expectRequest(requests[4], { method: 'GET', url: `${API}/boards/${boardOne.id}` });
		expectRequest(requests[5], {
			method: 'PUT',
			url: `${API}/boards/${boardOne.id}`,
			body: { title: boardGet.title, color: boardGet.color, archived: true },
		});
		expectRequest(requests[0], { method: 'GET', url: `${API}/boards/${boardOne.id}` });
		expectRequest(requests[1], {
			method: 'PUT',
			url: `${API}/boards/${boardOne.id}`,
			body: {
				title: 'Updated Board Zero',
				color: '112233',
				archived: boardGet.archived,
			},
		});
		expectRequest(requests[2], { method: 'GET', url: `${API}/boards/${boardTwo.id}` });
		expectRequest(requests[3], {
			method: 'PUT',
			url: `${API}/boards/${boardTwo.id}`,
			body: {
				title: 'Updated Board One',
				color: 'ff0000',
				archived: true,
			},
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: parsedBoardUpdate, pairedItem: { item: 0 } },
			{ json: parsedBoardUpdate, pairedItem: { item: 1 } },
			{ json: parsedBoardUpdate, pairedItem: { item: 2 } },
			{ json: parsedBoardUpdate, pairedItem: { item: 3 } },
		]);
	});

	it('board delete sends DELETE for each board and returns string ids', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: { resource: 'board', operation: 'delete', board: locator(boardOne.id) },
				},
				{
					params: { resource: 'board', operation: 'delete', board: locator(boardTwo.id) },
				},
			],
			replies: [boardDelete, boardDelete],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'DELETE',
			url: `${API}/boards/${boardOne.id}`,
		});
		expectRequest(requests[1], {
			method: 'DELETE',
			url: `${API}/boards/${boardTwo.id}`,
		});
		expect(output[0]).toEqual([
			{ json: { id: String(boardOne.id), deleted: true }, pairedItem: { item: 0 } },
			{ json: { id: String(boardTwo.id), deleted: true }, pairedItem: { item: 1 } },
		]);
	});

	it('stack create posts title and order per item', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'stack',
						operation: 'create',
						board: locator(boardOne.id),
						title: 'Created Stack Zero',
						order: 0,
					},
				},
				{
					params: {
						resource: 'stack',
						operation: 'create',
						board: locator(boardTwo.id),
						title: 'Created Stack One',
						order: 1,
					},
				},
			],
			replies: [stackCreate, stackCreate],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/boards/${boardOne.id}/stacks`,
			body: { title: 'Created Stack Zero', order: 0 },
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/boards/${boardTwo.id}/stacks`,
			body: { title: 'Created Stack One', order: 1 },
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: parsedStackCreate, pairedItem: { item: 0 } },
			{ json: parsedStackCreate, pairedItem: { item: 1 } },
		]);
		expectRawFields(output[0][0].json, stackCreate, STACK_FIELDS);
	});

	it('stack get many requests each board stacks URL and pairs outputs', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'stack',
						operation: 'getAll',
						board: locator(boardOne.id),
						returnAll: false,
						limit: 1,
					},
				},
				{
					params: {
						resource: 'stack',
						operation: 'getAll',
						board: locator(boardTwo.id),
						returnAll: true,
						limit: 1,
					},
				},
				{
					params: {
						resource: 'stack',
						operation: 'getAll',
						board: locator(boardOne.id),
						returnAll: false,
						limit: 2,
					},
				},
			],
			replies: [stacksList, stacksList, stacksList],
		});

		expect(requests).toHaveLength(3);
		expectRequest(requests[2], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[0], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: `${API}/boards/${boardTwo.id}/stacks`,
		});
		expect(output[0]).toEqual([
			{ json: parsedStacks[0], pairedItem: { item: 0 } },
			...parsedStacks.map((stack) => ({ json: stack, pairedItem: { item: 1 } })),
			...parsedStacks.slice(0, 2).map((stack) => ({ json: stack, pairedItem: { item: 2 } })),
		]);
	});

	it('card create posts per item fields including null duedate', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'card',
						operation: 'create',
						board: locator(boardOne.id),
						stack: locator(stackOne.id),
						title: 'Created Card Zero',
						description: 'Description zero',
						dueDate: '',
						type: 'plain',
						order: 0,
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'create',
						board: locator(boardTwo.id),
						stack: locator(stackTwo.id),
						title: 'Created Card One',
						description: '',
						dueDate: '2026-03-04T05:06:07+01:00',
						type: 'plain',
						order: 2,
					},
				},
			],
			replies: [cardCreate, cardCreate],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: `${API}/boards/${boardOne.id}/stacks/${stackOne.id}/cards`,
			body: {
				title: 'Created Card Zero',
				type: 'plain',
				order: 0,
				description: 'Description zero',
				duedate: null,
			},
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${API}/boards/${boardTwo.id}/stacks/${stackTwo.id}/cards`,
			body: {
				title: 'Created Card One',
				type: 'plain',
				order: 2,
				duedate: '2026-03-04T04:06:07.000Z',
			},
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: parsedCardCreate, pairedItem: { item: 0 } },
			{ json: parsedCardCreate, pairedItem: { item: 1 } },
		]);
	});

	it('card get loads stacks then the card for each item', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'card',
						operation: 'get',
						board: locator(boardOne.id),
						cardId: String(cardOne.id),
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'get',
						board: locator(boardTwo.id),
						cardId: String(cardTwo.id),
					},
				},
			],
			replies: [stacksList, cardGet, stacksList, cardGet],
		});

		expect(requests).toHaveLength(4);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks/${stackIdForCard(cardOne.id)}/cards/${cardOne.id}`,
		});
		expectRequest(requests[2], {
			method: 'GET',
			url: `${API}/boards/${boardTwo.id}/stacks`,
		});
		expectRequest(requests[3], {
			method: 'GET',
			url: `${API}/boards/${boardTwo.id}/stacks/${stackIdForCard(cardTwo.id)}/cards/${cardTwo.id}`,
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: parsedCardGet, pairedItem: { item: 0 } },
			{ json: parsedCardGet, pairedItem: { item: 1 } },
		]);
		expectRawFields(output[0][0].json, cardGet, CARD_FIELDS);
	});

	it('card get many filters by stack and applies per item limit', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'card',
						operation: 'getAll',
						board: locator(boardOne.id),
						stackFilter: locator(stackOne.id),
						returnAll: true,
						limit: 10,
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'getAll',
						board: locator(boardTwo.id),
						returnAll: false,
						limit: 1,
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'getAll',
						board: locator(boardOne.id),
						stackFilter: locator(stackTwo.id),
						returnAll: true,
						limit: 10,
					},
				},
			],
			replies: [stacksList, stacksList, stacksList],
		});

		expect(requests).toHaveLength(3);
		expectRequest(requests[2], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[0], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: `${API}/boards/${boardTwo.id}/stacks`,
		});
		const parsedStackOneCards = parsedStacks
			.filter((stack) => stack.id === stackOne.id)
			.flatMap((stack) => stack.cards);
		const parsedAllCards = parsedStacks.flatMap((stack) => stack.cards);
		expect(output[0]).toEqual([
			...parsedStackOneCards.map((card) => ({ json: card, pairedItem: { item: 0 } })),
			{ json: parsedAllCards[0], pairedItem: { item: 1 } },
			...parsedStacks
				.filter((stack) => stack.id === stackTwo.id)
				.flatMap((stack) => stack.cards)
				.map((card) => ({ json: card, pairedItem: { item: 2 } })),
		]);
	});

	it('card update GETs stacks and card then PUTs the full whitelist body', async () => {
		// The recorded card has no due date; override so keeping and clearing it are observable.
		const dueCard = { ...cardGet, duedate: '2026-05-01T10:00:00+00:00' };
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'card',
						operation: 'update',
						board: locator(boardOne.id),
						cardId: String(cardOne.id),
						title: 'Updated Card Zero',
						description: '',
						dueDate: '',
						additionalFields: {},
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'update',
						board: locator(boardTwo.id),
						cardId: String(cardTwo.id),
						title: '',
						description: 'Updated description',
						dueDate: '',
						additionalFields: { clearDueDate: true },
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'update',
						board: locator(boardOne.id),
						cardId: String(cardOne.id),
						title: 'Updated Card Two',
						description: '',
						dueDate: '2026-03-04T05:06:07+01:00',
						additionalFields: {},
					},
				},
			],
			replies: [
				stacksList,
				dueCard,
				cardUpdateRaw,
				stacksList,
				dueCard,
				cardUpdateRaw,
				stacksList,
				dueCard,
				cardUpdateRaw,
			],
		});

		expect(requests).toHaveLength(9);
		const stackOneId = stackIdForCard(cardOne.id);
		const stackTwoId = stackIdForCard(cardTwo.id);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks/${stackOneId}/cards/${cardOne.id}`,
		});
		expectRequest(requests[2], {
			method: 'PUT',
			url: `${API}/boards/${boardOne.id}/stacks/${stackOneId}/cards/${cardOne.id}`,
			body: {
				title: 'Updated Card Zero',
				description: cardGet.description ?? '',
				type: cardGet.type ?? 'plain',
				owner: ownerUid(cardGet),
				order: cardGet.order ?? 0,
				duedate: dueCard.duedate,
			},
		});
		expectRequest(requests[3], {
			method: 'GET',
			url: `${API}/boards/${boardTwo.id}/stacks`,
		});
		expectRequest(requests[4], {
			method: 'GET',
			url: `${API}/boards/${boardTwo.id}/stacks/${stackTwoId}/cards/${cardTwo.id}`,
		});
		expectRequest(requests[5], {
			method: 'PUT',
			url: `${API}/boards/${boardTwo.id}/stacks/${stackTwoId}/cards/${cardTwo.id}`,
			body: {
				title: cardGet.title,
				description: 'Updated description',
				type: cardGet.type ?? 'plain',
				owner: ownerUid(cardGet),
				order: cardGet.order ?? 0,
				duedate: null,
			},
		});
		expectRequest(requests[6], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[7], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks/${stackOneId}/cards/${cardOne.id}`,
		});
		expectRequest(requests[8], {
			method: 'PUT',
			url: `${API}/boards/${boardOne.id}/stacks/${stackOneId}/cards/${cardOne.id}`,
			body: {
				title: 'Updated Card Two',
				description: cardGet.description ?? '',
				type: cardGet.type ?? 'plain',
				owner: ownerUid(cardGet),
				order: cardGet.order ?? 0,
				duedate: '2026-03-04T04:06:07.000Z',
			},
		});
		expect(expectedOutput(output[0])).toEqual([
			{ json: parsedCardUpdate, pairedItem: { item: 0 } },
			{ json: parsedCardUpdate, pairedItem: { item: 1 } },
			{ json: parsedCardUpdate, pairedItem: { item: 2 } },
		]);
	});

	it('card delete resolves the stack then sends DELETE and returns string ids', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'card',
						operation: 'delete',
						board: locator(boardOne.id),
						cardId: String(cardOne.id),
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'delete',
						board: locator(boardTwo.id),
						cardId: String(cardTwo.id),
					},
				},
			],
			replies: [stacksList, cardDelete, stacksList, cardDelete],
		});

		expect(requests).toHaveLength(4);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expectRequest(requests[1], {
			method: 'DELETE',
			url: `${API}/boards/${boardOne.id}/stacks/${stackIdForCard(cardOne.id)}/cards/${cardOne.id}`,
		});
		expectRequest(requests[2], {
			method: 'GET',
			url: `${API}/boards/${boardTwo.id}/stacks`,
		});
		expectRequest(requests[3], {
			method: 'DELETE',
			url: `${API}/boards/${boardTwo.id}/stacks/${stackIdForCard(cardTwo.id)}/cards/${cardTwo.id}`,
		});
		expect(output[0]).toEqual([
			{ json: { id: String(cardOne.id), deleted: true }, pairedItem: { item: 0 } },
			{ json: { id: String(cardTwo.id), deleted: true }, pairedItem: { item: 1 } },
		]);
	});

	it('reads resource and operation for each item', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{ params: { resource: 'board', operation: 'get', board: locator(boardOne.id) } },
				{
					params: {
						resource: 'stack',
						operation: 'getAll',
						board: locator(boardTwo.id),
						returnAll: true,
					},
				},
			],
			replies: [boardGet, stacksList],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], { method: 'GET', url: `${API}/boards/${boardOne.id}` });
		expectRequest(requests[1], { method: 'GET', url: `${API}/boards/${boardTwo.id}/stacks` });
		expect(output[0]).toEqual([
			{ json: parsedBoardGet, pairedItem: { item: 0 } },
			...parsedStacks.map((stack) => ({ json: stack, pairedItem: { item: 1 } })),
		]);
	});

	// TODO(#172): unskip when #172 is fixed — a label's null cardId is output as 0.
	it.skip('board get keeps label cardId null (#172)', async () => {
		const { output } = await runExecute(node, {
			items: [boardOne, boardTwo].map((board) => ({
				params: { resource: 'board', operation: 'get', board: locator(board.id) },
			})),
			replies: [boardGet, boardGet],
		});

		expect(output[0].map((item) => item.json.labels)).toEqual([boardGet.labels, boardGet.labels]);
	});

	// TODO(#122): unskip when #122 is fixed — empty list Get Many throws "not supported"; #54 decides the empty output shape, so assert only that it does not fail.
	it.skip('board get many with an empty boards list does not fail (#122)', async () => {
		const { output } = await runExecute(node, {
			items: [
				{ params: { resource: 'board', operation: 'getAll', returnAll: true } },
				{ params: { resource: 'board', operation: 'getAll', returnAll: false, limit: 5 } },
			],
			replies: [boardsListEmpty, boardsListEmpty],
		});

		expect(output).toBeDefined();
	});

	// TODO(#122): unskip when #122 is fixed — empty list Get Many throws "not supported"; #54 decides the empty output shape, so assert only that it does not fail.
	it.skip('stack get many with an empty stacks list does not fail (#122)', async () => {
		const { output } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'stack',
						operation: 'getAll',
						board: locator(boardOne.id),
						returnAll: true,
					},
				},
				{
					params: {
						resource: 'stack',
						operation: 'getAll',
						board: locator(boardTwo.id),
						returnAll: false,
						limit: 5,
					},
				},
			],
			replies: [stacksListEmpty, stacksListEmpty],
		});

		expect(output).toBeDefined();
	});

	// TODO(#122): unskip when #122 is fixed — empty list Get Many throws "not supported"; #54 decides the empty output shape, so assert only that it does not fail.
	it.skip('card get many with an empty stacks list does not fail (#122)', async () => {
		const { output } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'card',
						operation: 'getAll',
						board: locator(boardOne.id),
						returnAll: true,
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'getAll',
						board: locator(boardTwo.id),
						returnAll: false,
						limit: 5,
					},
				},
			],
			replies: [stacksListEmpty, stacksListEmpty],
		});

		expect(output).toBeDefined();
	});

	it('card move PUTs reorder and returns moved ids on the recorded card-list reply (#118)', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'card',
						operation: 'move',
						board: locator(boardOne.id),
						cardId: String(cardOne.id),
						toStack: locator(stackTwo.id),
						order: 0,
					},
				},
				{
					params: {
						resource: 'card',
						operation: 'move',
						board: locator(boardTwo.id),
						cardId: String(cardTwo.id),
						toStack: locator(stackOne.id),
						order: 2,
					},
				},
			],
			replies: [cardReorder, cardReorder],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'PUT',
			url: `${API}/boards/${boardOne.id}/stacks/${stackTwo.id}/cards/${cardOne.id}/reorder`,
			body: { order: 0, stackId: stackTwo.id },
		});
		expectRequest(requests[1], {
			method: 'PUT',
			url: `${API}/boards/${boardTwo.id}/stacks/${stackOne.id}/cards/${cardTwo.id}/reorder`,
			body: { order: 2, stackId: stackOne.id },
		});
		expect(output[0]).toEqual([
			{
				json: {
					id: String(cardOne.id),
					stackId: String(stackTwo.id),
					order: 0,
					moved: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					id: String(cardTwo.id),
					stackId: String(stackOne.id),
					order: 2,
					moved: true,
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('card move fails instead of reporting moved when the reply is not JSON (#118)', async () => {
		await expect(
			runExecute(node, {
				items: [
					{
						params: {
							resource: 'card',
							operation: 'move',
							board: locator(boardOne.id),
							cardId: String(cardOne.id),
							toStack: locator(stackTwo.id),
							order: 0,
						},
					},
				],
				replies: ['<html>Login</html>'],
			}),
		).rejects.toThrow('the action may have been applied');
	});
});

describe('NextcloudDeck pickers through listSearch', () => {
	it('getBoards lists active boards with string values', async () => {
		const { result, requests } = await runListSearch(getBoards, {
			replies: [boardsList],
			currentParams: {},
		});

		expect(requests).toHaveLength(1);
		expectRequest(requests[0], { method: 'GET', url: `${API}/boards` });
		expect(result).toEqual({
			results: activeBoards.map((board) => ({
				name: board.title,
				value: String(board.id),
			})),
		});
	});

	it('getBoards narrows by the typed text, ignoring case and surrounding spaces', async () => {
		const { result } = await runListSearch(getBoards, {
			replies: [boardsList],
			currentParams: {},
			filter: '  BOARD a ',
		});

		const expected = activeBoards
			.filter((board) => board.title.toLowerCase().includes('board a'))
			.map((board) => ({ name: board.title, value: String(board.id) }));
		expect(expected.length).toBeGreaterThanOrEqual(1);
		expect(result).toEqual({ results: expected });
	});

	it('getBoards returns no results when the typed text matches nothing', async () => {
		const { result } = await runListSearch(getBoards, {
			replies: [boardsList],
			currentParams: {},
			filter: 'no-such-board',
		});

		expect(result).toEqual({ results: [] });
	});

	it('getBoards keeps every board when the filter is empty', async () => {
		const { result } = await runListSearch(getBoards, {
			replies: [boardsList],
			currentParams: {},
			filter: '',
		});

		expect(result).toEqual({
			results: activeBoards.map((board) => ({ name: board.title, value: String(board.id) })),
		});
	});

	it('getStacks lists stacks for the current board with string values', async () => {
		const { result, requests } = await runListSearch(getStacks, {
			replies: [stacksList],
			currentParams: { board: locator(boardOne.id) },
		});

		expect(requests).toHaveLength(1);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${API}/boards/${boardOne.id}/stacks`,
		});
		expect(result).toEqual({
			results: stacksList.map((stack) => ({
				name: stack.title,
				value: String(stack.id),
			})),
		});
	});

	it('getStacks narrows by the typed text, ignoring case and surrounding spaces', async () => {
		const { result } = await runListSearch(getStacks, {
			replies: [stacksList],
			currentParams: { board: locator(boardOne.id) },
			filter: '  STACK one ',
		});

		const expected = stacksList
			.filter((stack) => stack.title.toLowerCase().includes('stack one'))
			.map((stack) => ({ name: stack.title, value: String(stack.id) }));
		expect(expected.length).toBeGreaterThanOrEqual(1);
		expect(result).toEqual({ results: expected });
	});

	it('getStacks returns no results when the typed text matches nothing', async () => {
		const { result } = await runListSearch(getStacks, {
			replies: [stacksList],
			currentParams: { board: locator(boardOne.id) },
			filter: 'no-such-stack',
		});

		expect(result).toEqual({ results: [] });
	});

	it('getStacks keeps every stack when the filter is empty', async () => {
		const { result } = await runListSearch(getStacks, {
			replies: [stacksList],
			currentParams: { board: locator(boardOne.id) },
			filter: ' ',
		});

		expect(result).toEqual({
			results: stacksList.map((stack) => ({
				name: stack.title,
				value: String(stack.id),
			})),
		});
	});
});
