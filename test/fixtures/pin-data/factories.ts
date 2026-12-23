import { faker } from '@faker-js/faker';

import type {
	DeckBoard,
	DeckUser,
} from '../../../nodes/NextcloudDeck/repositories/DeckBoard.repository';
import type { DeckCard } from '../../../nodes/NextcloudDeck/repositories/DeckCard.repository';
import type { DeckStack } from '../../../nodes/NextcloudDeck/repositories/DeckStack.repository';
import type { DirectoryEntry, ParsedShare } from '../../../nodes/NextcloudFiles/FilesInterface';
import type { NewsFeed, NewsFolder, NewsItem } from '../../../nodes/NextcloudNews/NewsInterface';

export type PinEntities = {
	deckCard: DeckCard;
	deckBoard: DeckBoard;
	deckStack: DeckStack;
	newsItem: NewsItem;
	newsFeed: NewsFeed;
	newsFolder: NewsFolder;
	directoryEntry: DirectoryEntry;
	parsedShare: ParsedShare;
};

export type PinEntityKey = keyof PinEntities;

export type Factory<T> = (overrides?: Partial<T>) => T;

export type Factories = {
	[K in keyof PinEntities]: (overrides?: Partial<PinEntities[K]>) => PinEntities[K];
};

export const pinDataTargets: Record<PinEntityKey, string> = {
	deckCard: 'deck/card.json',
	deckBoard: 'deck/board.json',
	deckStack: 'deck/stack.json',
	newsItem: 'news/item.json',
	newsFeed: 'news/feed.json',
	newsFolder: 'news/folder.json',
	directoryEntry: 'files/directory-entry.json',
	parsedShare: 'files/parsed-share.json',
};

type Complete<T> = { [K in keyof T]-?: unknown };

const SEEDS: Record<PinEntityKey, number> = {
	deckCard: 101,
	deckBoard: 102,
	deckStack: 103,
	newsItem: 201,
	newsFeed: 202,
	newsFolder: 203,
	directoryEntry: 301,
	parsedShare: 302,
};

const MIN_TIMESTAMP = 1_700_000_000;
const MAX_TIMESTAMP = 1_760_000_000;

function nextId(): number {
	return faker.number.int({ min: 1, max: 99_999 });
}

function nextTimestamp(): number {
	return faker.number.int({ min: MIN_TIMESTAMP, max: MAX_TIMESTAMP });
}

function isoAfter(timestampSeconds: number, deltaSeconds: number): string {
	return new Date((timestampSeconds + deltaSeconds) * 1000).toISOString();
}

function makeDeckUser(): DeckUser {
	const uid = faker.string.alphanumeric({ length: 8 }).toLowerCase();
	return {
		primaryKey: uid,
		uid,
		displayname: faker.person.fullName(),
	};
}

function makeDeckLabel(boardId: number, cardId: number | null) {
	return {
		id: nextId(),
		title: faker.lorem.words({ min: 1, max: 2 }),
		color: faker.color.rgb(),
		boardId,
		cardId,
	};
}

function createDeckCard(overrides: Partial<DeckCard> = {}): DeckCard {
	faker.seed(SEEDS.deckCard);
	const id = nextId();
	const boardId = nextId();
	const stackId = nextId();
	const createdAt = nextTimestamp();
	const owner = makeDeckUser();
	const labels = [makeDeckLabel(boardId, id)];
	const assignedUsers = [
		{
			id: nextId(),
			participant: makeDeckUser(),
			cardId: id,
		},
	];

	const entity = {
		id,
		title: faker.lorem.words({ min: 2, max: 4 }),
		description: faker.lorem.sentence(),
		stackId,
		type: 'plain',
		owner,
		order: faker.number.int({ min: 0, max: 10 }),
		archived: false,
		done: null,
		duedate: isoAfter(createdAt, 7 * 24 * 60 * 60),
		labels,
		assignedUsers,
		attachments: [],
		attachmentCount: 0,
		commentsUnread: 0,
		commentsCount: 0,
		overdue: 0,
		createdAt,
		lastModified: createdAt + 60,
		deletedAt: 0,
		lastEditor: null,
		ETag: faker.string.uuid(),
	} satisfies Complete<DeckCard>;

	return { ...entity, ...overrides };
}

function createDeckBoard(overrides: Partial<DeckBoard> = {}): DeckBoard {
	faker.seed(SEEDS.deckBoard);
	const id = nextId();
	const owner = makeDeckUser();
	const labels = [makeDeckLabel(id, null)];
	const acl = [
		{
			id: nextId(),
			participant: makeDeckUser(),
			type: faker.helpers.arrayElement([0, 1, 7] as const),
			boardId: id,
			permissionEdit: true,
			permissionShare: false,
			permissionManage: false,
			owner: false,
		},
	];

	const entity = {
		id,
		title: faker.lorem.words({ min: 2, max: 4 }),
		color: faker.color.rgb(),
		owner,
		archived: false,
		labels,
		acl,
		permissions: {
			PERMISSION_READ: true,
			PERMISSION_EDIT: true,
			PERMISSION_MANAGE: false,
			PERMISSION_SHARE: false,
		},
		users: [owner, makeDeckUser()],
		shared: faker.number.int({ min: 0, max: 5 }),
		deletedAt: 0,
		lastModified: nextTimestamp(),
		settings: {
			'notify-due': faker.helpers.arrayElement(['off', 'assigned', 'all'] as const),
			calendar: true,
			cardDetailsInModal: false,
			cardIdBadge: true,
		},
		stacks: [],
		activeSessions: [],
		ETag: faker.string.uuid(),
	} satisfies Complete<DeckBoard>;

	return { ...entity, ...overrides };
}

function createDeckStack(overrides: Partial<DeckStack> = {}): DeckStack {
	faker.seed(SEEDS.deckStack);
	const id = nextId();
	const boardId = nextId();
	const title = faker.lorem.words({ min: 1, max: 3 });
	const order = faker.number.int({ min: 0, max: 10 });
	const lastModified = nextTimestamp();
	const etag = faker.string.uuid();
	const card = createDeckCard({ stackId: id });

	const entity = {
		id,
		title,
		boardId,
		cards: [card],
		order,
		deletedAt: 0,
		lastModified,
		ETag: etag,
	} satisfies Complete<DeckStack>;

	return { ...entity, ...overrides };
}

function createNewsItem(overrides: Partial<NewsItem> = {}): NewsItem {
	faker.seed(SEEDS.newsItem);
	const id = nextId();
	const pubDate = nextTimestamp();

	const entity = {
		id,
		guid: faker.string.uuid(),
		guidHash: faker.string.alphanumeric({ length: 32 }),
		url: faker.internet.url(),
		title: faker.lorem.words({ min: 3, max: 6 }),
		author: faker.person.fullName(),
		pubDate,
		body: faker.lorem.paragraph(),
		feedId: nextId(),
		unread: false,
		starred: false,
		lastModified: pubDate + 120,
	} satisfies Complete<NewsItem>;

	return { ...entity, ...overrides };
}

function createNewsFeed(overrides: Partial<NewsFeed> = {}): NewsFeed {
	faker.seed(SEEDS.newsFeed);

	const entity = {
		id: nextId(),
		url: faker.internet.url(),
		title: faker.lorem.words({ min: 2, max: 5 }),
		faviconLink: faker.internet.url(),
		added: nextTimestamp(),
		folderId: nextId(),
		unreadCount: faker.number.int({ min: 0, max: 50 }),
		link: faker.internet.url(),
		pinned: false,
		nextUpdateTime: nextTimestamp(),
	} satisfies Complete<NewsFeed>;

	return { ...entity, ...overrides };
}

function createNewsFolder(overrides: Partial<NewsFolder> = {}): NewsFolder {
	faker.seed(SEEDS.newsFolder);

	const entity = {
		id: nextId(),
		name: faker.lorem.words({ min: 1, max: 3 }),
	} satisfies Complete<NewsFolder>;

	return { ...entity, ...overrides };
}

function createDirectoryEntry(overrides: Partial<DirectoryEntry> = {}): DirectoryEntry {
	faker.seed(SEEDS.directoryEntry);
	const basename = `${faker.lorem.slug({ min: 1, max: 2 })}.txt`;
	const owner = faker.string.alphanumeric({ length: 8 }).toLowerCase();
	const lastModified = isoAfter(nextTimestamp(), 0);

	const entity = {
		href: `/remote.php/dav/files/${owner}/Documents/${basename}`,
		basename,
		path: `/Documents/${basename}`,
		isFolder: false,
		size: faker.number.int({ min: 1, max: 1_000_000 }),
		lastModified,
		contentType: faker.helpers.arrayElement(['text/plain', 'application/pdf', 'image/png']),
		etag: faker.string.alphanumeric({ length: 16 }).toLowerCase(),
	} satisfies Complete<DirectoryEntry>;

	return { ...entity, ...overrides };
}

function createParsedShare(overrides: Partial<ParsedShare> = {}): ParsedShare {
	faker.seed(SEEDS.parsedShare);
	const owner = faker.string.alphanumeric({ length: 8 }).toLowerCase();
	const sharedAt = nextTimestamp();

	const entity = {
		id: nextId(),
		shareType: faker.helpers.arrayElement([0, 1, 3] as const),
		shareWith: faker.internet.email(),
		path: `/Documents/${faker.lorem.slug({ min: 1, max: 2 })}.txt`,
		permissions: faker.number.int({ min: 1, max: 31 }),
		url: faker.internet.url(),
		token: faker.string.alphanumeric({ length: 15 }),
		expiration: isoAfter(sharedAt, 30 * 24 * 60 * 60),
		note: faker.lorem.sentence(),
		publicUpload: false,
		uidOwner: owner,
		displaynameOwner: faker.person.fullName(),
		itemType: 'file',
		mimetype: 'text/plain',
	} satisfies Complete<ParsedShare>;

	return { ...entity, ...overrides };
}

export const factories: Factories = {
	deckCard: createDeckCard,
	deckBoard: createDeckBoard,
	deckStack: createDeckStack,
	newsItem: createNewsItem,
	newsFeed: createNewsFeed,
	newsFolder: createNewsFolder,
	directoryEntry: createDirectoryEntry,
	parsedShare: createParsedShare,
};
