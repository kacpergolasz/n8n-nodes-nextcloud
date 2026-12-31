import {
	itemGetAll,
	newsItemsNextOffsetHint,
	resolveNewsItemsListScope,
} from '../resources/item/getAll';

const CREDENTIALS = {
	baseUrl: 'https://cloud.example.com',
	username: 'alice',
	appPassword: 'secret',
};

describe('newsItemsNextOffsetHint', () => {
	it('returns the lowest id when the page is full', () => {
		expect(newsItemsNextOffsetHint([{ id: 50 }, { id: 43 }, { id: 60 }], 3)).toBe(43);
	});

	it('returns null for a partial page (end of list)', () => {
		expect(newsItemsNextOffsetHint([{ id: 50 }, { id: 43 }], 20)).toBeNull();
	});

	it('returns null for an empty page', () => {
		expect(newsItemsNextOffsetHint([], 20)).toBeNull();
	});

	it('returns null when batchSize is -1 (fetch all)', () => {
		expect(newsItemsNextOffsetHint([{ id: 1 }, { id: 2 }], -1)).toBeNull();
	});
});

describe('resolveNewsItemsListScope', () => {
	it('defaults to All when no filters are set', () => {
		expect(resolveNewsItemsListScope({ starredOnly: false })).toEqual({ type: 3, id: 0 });
	});

	it('uses feed when set (wins over folder and starred)', () => {
		expect(
			resolveNewsItemsListScope({ feedId: 67, folderId: 12, starredOnly: true }),
		).toEqual({ type: 0, id: 67 });
	});

	it('uses folder when feed is empty', () => {
		expect(resolveNewsItemsListScope({ folderId: 12, starredOnly: true })).toEqual({
			type: 1,
			id: 12,
		});
	});

	it('uses starred only when feed and folder are empty', () => {
		expect(resolveNewsItemsListScope({ starredOnly: true })).toEqual({ type: 2, id: 0 });
	});
});

describe('itemGetAll', () => {
	const httpRequestWithAuthentication = vi.fn();

	function makeContext(params: Record<string, unknown>) {
		return {
			getInputData: () => [{ json: {} }],
			getNodeParameter: (
				name: string,
				_index: number,
				fallback?: unknown,
				options?: { extractValue?: boolean; ensureType?: string },
			) => {
				let value = Object.prototype.hasOwnProperty.call(params, name)
					? params[name]
					: fallback;
				if (
					options?.extractValue &&
					value !== null &&
					typeof value === 'object' &&
					'value' in (value as object)
				) {
					value = (value as { value: unknown }).value;
				}
				if (options?.ensureType === 'string' && value !== undefined && value !== null) {
					return String(value);
				}
				return value;
			},
			getCredentials: async () => CREDENTIALS,
			helpers: {
				httpRequestWithAuthentication,
			},
		};
	}

	beforeEach(() => {
		httpRequestWithAuthentication.mockReset();
	});

	it('returns { items: [], nextOffset: null } when News returns no items', async () => {
		httpRequestWithAuthentication.mockResolvedValue({ items: [] });

		const result = await itemGetAll(
			makeContext({
				limit: 10,
				offset: 0,
				folderFilter: { mode: 'list', value: '' },
				feedFilter: { mode: 'list', value: '' },
				starredOnly: false,
				unreadOnly: false,
				oldestFirst: false,
			}) as never,
			{ itemIndex: 0, credentials: CREDENTIALS },
		);

		expect(result).toEqual([
			{
				json: { items: [], nextOffset: null },
				pairedItem: { item: 0 },
			},
		]);
	});
});
