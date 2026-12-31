import { loadReply, runListSearch } from '../../shared/test/executeHarness';
import { getFeeds } from '../listSearch/getFeeds';
import { getFolders } from '../listSearch/getFolders';

interface FolderFixture {
	id: number;
	name: string;
}

interface FeedFixture {
	id: number;
	title: string;
	url: string;
	folderId?: number | null;
}

const foldersListRaw = loadReply('news', 'folders.list') as { folders: FolderFixture[] };
const feedsListRaw = loadReply('news', 'feeds.list') as { feeds: FeedFixture[] };

const folders = foldersListRaw.folders.map((folder) => ({
	name: folder.name,
	value: String(folder.id),
}));
const feeds = feedsListRaw.feeds.map((feed) => ({
	name: feed.title || feed.url,
	value: String(feed.id),
}));
const folderOne = foldersListRaw.folders[0];

describe('NextcloudNewsTrigger pickers through listSearch', () => {
	it('getFolders narrows by the typed text, ignoring case and surrounding spaces', async () => {
		const { result } = await runListSearch(getFolders, {
			replies: [foldersListRaw],
			currentParams: {},
			filter: '  FOLDER two ',
		});

		const expected = folders.filter((folder) => folder.name.toLowerCase().includes('folder two'));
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

		expect(result).toEqual({ results: folders });
	});

	it('getFeeds narrows by the typed text, ignoring case and surrounding spaces', async () => {
		const { result } = await runListSearch(getFeeds, {
			replies: [feedsListRaw],
			currentParams: {},
			filter: '  FEED two ',
		});

		const expected = feeds.filter((feed) => feed.name.toLowerCase().includes('feed two'));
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

		expect(result).toEqual({ results: feeds });
	});

	it('getFeeds combines the selected folder with the typed text', async () => {
		const { result } = await runListSearch(getFeeds, {
			replies: [feedsListRaw],
			currentParams: { folder: folderOne.id },
			filter: 'feed one',
		});

		const expected = feeds.filter(
			(feed, index) =>
				feedsListRaw.feeds[index].folderId === folderOne.id &&
				feed.name.toLowerCase().includes('feed one'),
		);
		expect(expected.length).toBeGreaterThanOrEqual(1);
		expect(result).toEqual({ results: expected });
	});
});
