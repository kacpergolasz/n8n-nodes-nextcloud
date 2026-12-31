import { inject } from 'vitest';

import { createAndPublish, deleteWorkflow, describeFailure, type Execution } from './n8n';
import { basicAuthHeader, publishFeedFile, rawNextcloudRequest } from './nextcloud';
import {
	ADMIN,
	locator,
	outputs,
	setupOAuth2Suite,
	changeUntilExecution,
	triggerNode,
	waitForWorkflowPublished,
	type OAuth2Suite,
} from './oauth2';

/**
 * Live verification of the Nextcloud News Trigger under OAuth2: activated polling
 * fires on articles of a new feed, and both pickers work through
 * dynamic-node-parameters.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');
const runId = Date.now().toString(36);
const NEWS_API = '/index.php/apps/news/api/v1-3';

describe('Nextcloud News Trigger under OAuth2 (live n8n + Nextcloud)', () => {
	let suite: OAuth2Suite;
	const folderName = `E2E News Trigger ${runId}`;
	let folderId: number;
	const feedIds: number[] = [];
	let execution: Execution;
	let folderPicker: Array<{ name: string; value: string }>;
	let feedPicker: Array<{ name: string; value: string }>;

	beforeAll(async () => {
		suite = await setupOAuth2Suite(n8nUrl, nextcloudUrl, 'news-trigger', runId);
		const authHeader = basicAuthHeader(ADMIN.user, ADMIN.password);
		const raw = async (method: string, path: string, body?: unknown) =>
			await rawNextcloudRequest(nextcloudUrl, authHeader, method, path, body);

		const workflow = {
			name: `E2E/news-trigger-${runId}`,
			nodes: [
				triggerNode(
					'News Trigger',
					'CUSTOM.nextcloudNewsTrigger',
					'oAuth2',
					suite.oauth,
					{
						folder: locator(''),
						feed: locator(''),
						unreadOnly: true,
						pageSize: 100,
						maxPagesPerPoll: 5,
					},
					220,
				),
			],
			connections: {},
		};
		const { id, versionId } = await createAndPublish(suite.n8n, workflow);
		try {
			await waitForWorkflowPublished(suite, id, versionId);
			const folder = await raw('POST', `${NEWS_API}/folders`, { name: folderName });
			if (folder.status !== 200) {
				throw new Error(`folder create failed: ${folder.status} ${JSON.stringify(folder.body)}`);
			}
			folderId = (folder.body as { folders: Array<{ id: number }> }).folders[0].id;

			execution = await changeUntilExecution(
				suite,
				n8nUrl,
				id,
				'news trigger execution',
				async (attempt) => {
					const tag = `news-trigger-${runId}-${attempt}`;
					const feedUrl = publishFeedFile(
						`e2e-${tag}.html`,
						`E2E News Trigger feed ${runId} ${attempt}`,
						tag,
					);
					const feed = await raw('POST', `${NEWS_API}/feeds`, { url: feedUrl, folderId });
					if (feed.status !== 200) {
						throw new Error(`feed create failed: ${feed.status} ${JSON.stringify(feed.body)}`);
					}
					feedIds.push((feed.body as { feeds: Array<{ id: number }> }).feeds[0].id);
				},
			);
		} finally {
			await deleteWorkflow(suite.n8n, id);
		}

		const folderResponse = await suite.n8n.json<{ data: { results: typeof folderPicker } }>(
			'/rest/dynamic-node-parameters/resource-locator-results',
			'POST',
			{
				path: 'folder',
				methodName: 'getFolders',
				nodeTypeAndVersion: { name: 'CUSTOM.nextcloudNewsTrigger', version: 1 },
				currentNodeParameters: {
					authentication: 'oAuth2',
					folder: locator(''),
				},
				credentials: { nextcloudOAuth2Api: suite.oauth },
			},
		);
		folderPicker = folderResponse.data.results;

		const feedResponse = await suite.n8n.json<{ data: { results: typeof feedPicker } }>(
			'/rest/dynamic-node-parameters/resource-locator-results',
			'POST',
			{
				path: 'feed',
				methodName: 'getFeeds',
				nodeTypeAndVersion: { name: 'CUSTOM.nextcloudNewsTrigger', version: 1 },
				currentNodeParameters: {
					authentication: 'oAuth2',
					folder: locator(''),
				},
				credentials: { nextcloudOAuth2Api: suite.oauth },
			},
		);
		feedPicker = feedResponse.data.results;
	});

	it('should fire the activated trigger when a new feed with articles appears under OAuth2', () => {
		expect(execution.status, describeFailure(execution)).toBe('success');
		const items = outputs(execution)['News Trigger'] ?? [];
		expect(items.length).toBeGreaterThanOrEqual(3);
		for (const item of items) {
			expect(feedIds).toContain(item.feedId);
		}
		expect(items.map((item) => item.title)).toEqual(
			expect.arrayContaining(['Item 1', 'Item 2', 'Item 3']),
		);
	});

	it('should list the new folder through getFolders under OAuth2', () => {
		expect(folderPicker).toEqual(
			expect.arrayContaining([{ name: folderName, value: String(folderId) }]),
		);
	});

	it('should list the new feed through getFeeds under OAuth2', () => {
		expect(feedPicker.map((option) => option.value)).toContain(String(feedIds[0]));
	});

	it('should not expose tokens or the client secret in the execution data', () => {
		expect(suite.leakedSecrets(JSON.stringify(execution))).toEqual([]);
	});
});
