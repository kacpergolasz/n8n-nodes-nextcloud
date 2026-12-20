import type { IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';

import { DeckClient } from '../deck.client';
import { createDeckClient, getCredentials } from '../GenericFunctions';
import { getBoards } from '../listSearch/getBoards';
import { getStacks } from '../listSearch/getStacks';
import { NextcloudDeck } from '../NextcloudDeck.node';

const BASIC_RAW = {
	baseUrl: 'https://cloud.example.com',
	username: 'alice',
	appPassword: 'basic-app-password-fixture',
};

const OAUTH2_RAW = {
	baseUrl: 'https://cloud.example.com',
	username: 'alice',
	clientSecret: 'oauth-client-secret-fixture',
	oauthTokenData: {
		access_token: 'oauth-access-token-fixture',
		refresh_token: 'oauth-refresh-token-fixture',
	},
};

function rawCredentialsFor(credentialName: string) {
	return credentialName === 'nextcloudOAuth2Api' ? OAUTH2_RAW : BASIC_RAW;
}

function mockNodeContext(authentication: string) {
	const httpRequestWithAuthentication = vi.fn(async () => [{ id: 1, title: 'Personal' }]);
	const getCredentialsMock = vi.fn(async (credentialName: string) =>
		rawCredentialsFor(credentialName),
	);
	const context = {
		getNodeParameter: vi.fn((name: string, _index: number, defaultValue?: unknown) =>
			name === 'authentication' ? authentication : defaultValue,
		),
		getCredentials: getCredentialsMock,
		helpers: { httpRequestWithAuthentication },
	} as unknown as IExecuteFunctions;
	return { context, httpRequestWithAuthentication, getCredentialsMock };
}

describe('NextcloudDeck authentication wiring', () => {
	const { description } = new NextcloudDeck();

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

describe('NextcloudDeck credential resolution', () => {
	it.each([
		['basicAuth', 'nextcloudApi', 'basicAuth'],
		['oAuth2', 'nextcloudOAuth2Api', 'oAuth2'],
	])(
		'resolves %s credentials with %s',
		async (authentication, credentialName, expectedAuthentication) => {
			const { context, getCredentialsMock } = mockNodeContext(authentication);

			const credentials = await getCredentials(context);

			expect(getCredentialsMock).toHaveBeenCalledWith(credentialName);
			expect(credentials).toMatchObject({
				authentication: expectedAuthentication,
				credentialName,
				baseUrl: 'https://cloud.example.com',
				username: 'alice',
			});
		},
	);
});

describe('DeckClient credential routing', () => {
	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
	])('authenticates %s requests with %s', async (authentication, credentialName) => {
		const { context, httpRequestWithAuthentication } = mockNodeContext(authentication);

		const client = await DeckClient.fromN8nContext(context);
		const result = await client.get('/boards');

		expect(result.success).toBe(true);
		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			credentialName,
			expect.objectContaining({
				method: 'GET',
				url: 'https://cloud.example.com/index.php/apps/deck/api/v1.0/boards',
			}),
		);
	});

	it('resolves the credential once per client', async () => {
		const { context, getCredentialsMock } = mockNodeContext('oAuth2');

		const client = await createDeckClient(context);
		await client.get('/boards');
		await client.get('/boards/1');

		expect(getCredentialsMock).toHaveBeenCalledTimes(1);
	});
});

describe('NextcloudDeck pickers', () => {
	function mockListContext(
		authentication: string,
		httpRequestWithAuthentication: ReturnType<typeof vi.fn>,
		extraParams: Record<string, unknown> = {},
	) {
		return {
			getNodeParameter: vi.fn((name: string, _index?: number, defaultValue?: unknown) => {
				if (name === 'authentication') return authentication;
				if (name in extraParams) return extraParams[name];
				return defaultValue;
			}),
			getCurrentNodeParameter: vi.fn((name: string) => extraParams[name]),
			getCredentials: vi.fn(async (credentialName: string) =>
				rawCredentialsFor(credentialName),
			),
			getNode: () => ({
				name: 'NextcloudDeck',
				type: 'nextcloudDeck',
				typeVersion: 1,
				position: [0, 0],
				parameters: {},
			}),
			helpers: { httpRequestWithAuthentication },
		} as unknown as ILoadOptionsFunctions;
	}

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
	])('lists boards with %s using %s', async (authentication, credentialName) => {
		const httpRequestWithAuthentication = vi.fn(async () => [
			{
				id: 1,
				title: 'Personal',
				color: '0082c9',
				owner: { primaryKey: 'alice', uid: 'alice', displayname: 'Alice' },
				archived: false,
				labels: [],
				acl: [],
				permissions: {
					PERMISSION_READ: true,
					PERMISSION_EDIT: true,
					PERMISSION_MANAGE: true,
					PERMISSION_SHARE: true,
				},
				users: [],
				deletedAt: 0,
			},
		]);
		const context = mockListContext(authentication, httpRequestWithAuthentication);

		const result = await getBoards.call(context);

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			credentialName,
			expect.objectContaining({ method: 'GET' }),
		);
		expect(result.results).toEqual([{ name: 'Personal', value: '1' }]);
	});

	it('lists stacks under OAuth2 with nextcloudOAuth2Api', async () => {
		const httpRequestWithAuthentication = vi.fn(async () => [
			{
				id: 3,
				title: 'Backlog',
				boardId: 42,
				cards: [],
				order: 0,
				deletedAt: 0,
				lastModified: 0,
			},
		]);
		const context = mockListContext('oAuth2', httpRequestWithAuthentication, {
			board: '42',
		});

		const result = await getStacks.call(context);

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			'nextcloudOAuth2Api',
			expect.objectContaining({
				url: 'https://cloud.example.com/index.php/apps/deck/api/v1.0/boards/42/stacks',
			}),
		);
		expect(result.results).toEqual([{ name: 'Backlog', value: '3' }]);
	});

	it('scrubs OAuth2 secrets from picker errors', async () => {
		const httpRequestWithAuthentication = vi.fn(async () => {
			throw new Error(
				`request failed with ${OAUTH2_RAW.oauthTokenData.access_token} ` +
					`${OAUTH2_RAW.oauthTokenData.refresh_token} ${OAUTH2_RAW.clientSecret}`,
			);
		});
		const context = mockListContext('oAuth2', httpRequestWithAuthentication);

		const error = await getBoards.call(context).catch((err: unknown) => err);
		const message = error instanceof Error ? error.message : String(error);

		expect(message).toContain('[REDACTED]');
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.access_token);
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.refresh_token);
		expect(message).not.toContain(OAUTH2_RAW.clientSecret);
	});
});

describe('NextcloudDeck OAuth2 error boundary', () => {
	it('scrubs access token, refresh token and client secret from thrown errors', async () => {
		const httpRequestWithAuthentication = vi.fn(async () => {
			throw new Error(
				`request failed with ${OAUTH2_RAW.oauthTokenData.access_token} ` +
					`${OAUTH2_RAW.oauthTokenData.refresh_token} ${OAUTH2_RAW.clientSecret}`,
			);
		});
		const context = {
			getInputData: () => [{ json: {} }],
			getNodeParameter: (name: string, _index: number, defaultValue?: unknown) => {
				if (name === 'authentication') return 'oAuth2';
				if (name === 'resource') return 'board';
				if (name === 'operation') return 'get';
				if (name === 'board') return '1';
				return defaultValue;
			},
			getCredentials: vi.fn(async (credentialName: string) => rawCredentialsFor(credentialName)),
			helpers: { httpRequestWithAuthentication },
			continueOnFail: () => true,
			getNode: () => ({
				name: 'NextcloudDeck',
				type: 'nextcloudDeck',
				typeVersion: 1,
				position: [0, 0],
				parameters: {},
			}),
		} as unknown as IExecuteFunctions;

		const [output] = await new NextcloudDeck().execute.call(context);
		const message = String(output[0].json.error);

		expect(message).toContain('[REDACTED]');
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.access_token);
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.refresh_token);
		expect(message).not.toContain(OAUTH2_RAW.clientSecret);
	});
});
