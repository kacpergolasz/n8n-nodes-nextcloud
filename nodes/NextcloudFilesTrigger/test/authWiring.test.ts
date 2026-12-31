import type { IPollFunctions } from 'n8n-workflow';

import { clearPathListSearchCache } from '../../NextcloudFiles/GenericFunctions';
import { loadReply, runListSearch, runPoll } from '../../shared/test/executeHarness';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudFilesTrigger } from '../NextcloudFilesTrigger.node';

const FOLDER_LIST_XML = loadReply('files', 'folder.list') as string;
const EMPTY_LIST_XML = '<d:multistatus xmlns:d="DAV:"></d:multistatus>';
const OAUTH_CREDENTIALS = {
	baseUrl: 'https://cloud.example.com',
	username: 'alice',
	clientSecret: 'oauth-client-secret',
	oauthTokenData: {
		access_token: 'oauth-access-token',
		refresh_token: 'oauth-refresh-token',
	},
};
const OAUTH_SECRETS = ['oauth-client-secret', 'oauth-access-token', 'oauth-refresh-token'];

function locator(value: string) {
	return { mode: 'id', value };
}

describe('Nextcloud Files Trigger authentication description', () => {
	const { description } = new NextcloudFilesTrigger();

	it('exposes an authentication selector first, defaulting to Basic Auth', () => {
		const [first] = description.properties;
		expect(first.name).toBe('authentication');
		expect(first.type).toBe('options');
		expect(first.noDataExpression).toBe(true);
		expect(first.default).toBe('basicAuth');
		expect(first.options).toEqual([
			{ name: 'Basic Auth', value: 'basicAuth' },
			{ name: 'OAuth2', value: 'oAuth2' },
		]);
	});

	it('gates each credential on its authentication mode', () => {
		expect(description.credentials).toEqual([
			{
				name: 'nextcloudApi',
				required: true,
				displayOptions: { show: { authentication: ['basicAuth'] } },
			},
			{
				name: 'nextcloudOAuth2Api',
				required: true,
				displayOptions: { show: { authentication: ['oAuth2'] } },
			},
		]);
	});
});

describe('Nextcloud Files Trigger credential routing', () => {
	const node = new NextcloudFilesTrigger();
	const baseParams = {
		folderToWatch: locator('/'),
		event: ['fileCreated'],
	};

	beforeEach(() => {
		clearPathListSearchCache();
	});

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
		[undefined, 'nextcloudApi'],
	])('polls with %s using %s', async (authentication, credentialName) => {
		const { requests } = await runPoll(node, {
			items: [
				{
					params: {
						...(authentication === undefined ? {} : { authentication }),
						...baseParams,
					},
				},
			],
			replies: [FOLDER_LIST_XML],
		});

		expect(requests).toHaveLength(1);
		expect(requests[0].credentialName).toBe(credentialName);
	});

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
		[undefined, 'nextcloudApi'],
	])('lists folders with %s using %s', async (authentication, credentialName) => {
		const { requests, result } = await runListSearch(getFolders, {
			currentParams: authentication === undefined ? {} : { authentication },
			replies: [FOLDER_LIST_XML, EMPTY_LIST_XML],
		});

		expect(requests.length).toBeGreaterThan(0);
		expect(requests.every((request) => request.credentialName === credentialName)).toBe(true);
		expect(result.results).toEqual([{ name: '📁 Subfolder', value: '/Subfolder' }]);
	});
});

describe('Nextcloud Files Trigger folder picker cache', () => {
	beforeEach(() => {
		clearPathListSearchCache();
	});

	it.each([
		['app password', 'basicAuth', { appPassword: 'right' }, { appPassword: 'wrong' }],
		[
			'access token',
			'oAuth2',
			{ oauthTokenData: { access_token: 'right' } },
			{ oauthTokenData: { access_token: 'wrong' } },
		],
	])(
		'does not serve a cached page to another %s for the same user',
		async (_name, authentication, owner, other) => {
			const shared = { baseUrl: 'https://cloud.example.com', username: 'alice' };
			await runListSearch(getFolders, {
				currentParams: { authentication },
				credentials: { ...shared, ...owner },
				replies: [FOLDER_LIST_XML, EMPTY_LIST_XML],
			});

			await expect(
				runListSearch(getFolders, {
					currentParams: { authentication },
					credentials: { ...shared, ...other },
					paginationToken: '1',
					replies: [new Error('401 Unauthorized')],
				}),
			).rejects.toThrow('401');
		},
	);
});

describe('Nextcloud trigger picker errors under OAuth2', () => {
	it.each([['folders', getFolders]])(
		'%s redacts the tokens and client secret',
		async (_name, picker) => {
			const error = await runListSearch(picker, {
				currentParams: { authentication: 'oAuth2' },
				credentials: OAUTH_CREDENTIALS,
				replies: [new Error(`refused: ${OAUTH_SECRETS.join(' ')}`)],
			}).then(
				() => undefined,
				(thrown: Error) => thrown,
			);

			expect(error?.message).toContain('[REDACTED]');
			for (const secret of OAUTH_SECRETS) {
				expect(error?.message).not.toContain(secret);
			}
		},
	);
});

describe('Nextcloud trigger poll with a credential that cannot be loaded', () => {
	it('reports the load failure as a NodeApiError', async () => {
		const context = {
			getMode: () => 'trigger',
			getNodeParameter: (name: string, fallback?: unknown) =>
				name === 'event' ? ['fileCreated'] : fallback,
			getCredentials: async () => {
				throw new Error('credential store unavailable');
			},
			getWorkflowStaticData: () => ({}),
			getNode: () => ({ name: 'trigger', type: 'trigger', typeVersion: 1, parameters: {} }),
		};

		const poll = new NextcloudFilesTrigger().poll;
		await expect(poll.call(context as unknown as IPollFunctions)).rejects.toMatchObject({
			name: 'NodeApiError',
			message: expect.stringContaining('credential store unavailable'),
		});
	});
});
