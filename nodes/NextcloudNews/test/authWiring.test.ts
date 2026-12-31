import type { IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';

import { getCredentials, newsRequest } from '../GenericFunctions';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudNews } from '../NextcloudNews.node';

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

describe('NextcloudNews authentication wiring', () => {
	const { description } = new NextcloudNews();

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

describe('NextcloudNews credential resolution', () => {
	function mockContext(authentication: string) {
		const httpRequestWithAuthentication = vi.fn(async () => ({ folders: [] }));
		const getCredentialsMock = vi.fn(async (credentialName: string) =>
			rawCredentialsFor(credentialName),
		);
		const context = {
			getInputData: () => [{ json: {} }],
			getNodeParameter: vi.fn((name: string, _index: number, defaultValue?: unknown) =>
				name === 'authentication' ? authentication : defaultValue,
			),
			getCredentials: getCredentialsMock,
			helpers: { httpRequestWithAuthentication },
		} as unknown as IExecuteFunctions;
		return { context, httpRequestWithAuthentication, getCredentialsMock };
	}

	it.each([
		['basicAuth', 'nextcloudApi', 'basicAuth'],
		['oAuth2', 'nextcloudOAuth2Api', 'oAuth2'],
	])(
		'resolves %s credentials with %s',
		async (authentication, credentialName, expectedAuthentication) => {
			const { context, getCredentialsMock } = mockContext(authentication);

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

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
	])('authenticates %s requests with %s', async (authentication, credentialName) => {
		const { context, httpRequestWithAuthentication } = mockContext(authentication);

		await newsRequest(context, 'GET', '/folders');

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			credentialName,
			expect.objectContaining({
				method: 'GET',
				url: 'https://cloud.example.com/index.php/apps/news/api/v1-3/folders',
			}),
		);
	});
});

describe('Nextcloud News OCS-APIRequest header', () => {
	it('marks OAuth2 requests as API requests so Nextcloud CORS accepts bearer auth', async () => {
		const httpRequestWithAuthentication = vi.fn(async () => ({ folders: [] }));
		const context = {
			getInputData: () => [{ json: {} }],
			getNodeParameter: vi.fn((name: string, _index: number, defaultValue?: string) =>
				name === 'authentication' ? 'oAuth2' : defaultValue,
			),
			getCredentials: vi.fn(async (credentialName: string) =>
				rawCredentialsFor(credentialName),
			),
			helpers: { httpRequestWithAuthentication },
		} as unknown as IExecuteFunctions;

		await newsRequest(context, 'POST', '/folders', { body: { name: 'Tech' } });

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			'nextcloudOAuth2Api',
			expect.objectContaining({
				headers: expect.objectContaining({ 'OCS-APIRequest': 'true' }),
			}),
		);
	});
});

describe('Nextcloud News trigger compatibility', () => {
	it('uses nextcloudApi when the context has no authentication parameter', async () => {
		const httpRequestWithAuthentication = vi.fn(async () => ({ folders: [] }));
		const getCredentialsMock = vi.fn(async (credentialName: string) =>
			rawCredentialsFor(credentialName),
		);
		const context = {
			getNodeParameter: vi.fn((name: string, fallback?: unknown) =>
				name === 'authentication' ? fallback : undefined,
			),
			getCredentials: getCredentialsMock,
			helpers: { httpRequestWithAuthentication },
		} as unknown as ILoadOptionsFunctions;

		const credentials = await getCredentials(context);
		await newsRequest(context, 'GET', '/folders');

		expect(getCredentialsMock).toHaveBeenCalledWith('nextcloudApi');
		expect(credentials).toMatchObject({
			authentication: 'basicAuth',
			credentialName: 'nextcloudApi',
		});
		expect(httpRequestWithAuthentication).toHaveBeenCalledWith('nextcloudApi', expect.anything());
	});
});

describe('Nextcloud News OAuth2 error boundary', () => {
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
				if (name === 'resource') return 'folder';
				if (name === 'operation') return 'create';
				if (name === 'name') return 'Tech';
				return defaultValue;
			},
			getCredentials: vi.fn(async (credentialName: string) => rawCredentialsFor(credentialName)),
			helpers: { httpRequestWithAuthentication },
			continueOnFail: () => true,
			getNode: () => ({
				name: 'NextcloudNews',
				type: 'nextcloudNews',
				typeVersion: 1,
				position: [0, 0],
				parameters: {},
			}),
		} as unknown as IExecuteFunctions;

		const [output] = await new NextcloudNews().execute.call(context);
		const message = String(output[0].json.error);

		expect(message).toContain('[REDACTED]');
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.access_token);
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.refresh_token);
		expect(message).not.toContain(OAUTH2_RAW.clientSecret);
	});
});

describe('Nextcloud News getFolders picker', () => {
	function mockListContext(
		authentication: string,
		httpRequestWithAuthentication: ReturnType<typeof vi.fn>,
	) {
		return {
			getNodeParameter: vi.fn((name: string, _index?: number, defaultValue?: unknown) => {
				if (name === 'authentication') return authentication;
				return defaultValue;
			}),
			getCredentials: vi.fn(async (credentialName: string) =>
				rawCredentialsFor(credentialName),
			),
			getNode: () => ({
				name: 'NextcloudNews',
				type: 'nextcloudNews',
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
	])('lists folders with %s using %s', async (authentication, credentialName) => {
		const httpRequestWithAuthentication = vi.fn(async () => ({
			folders: [{ id: 1, name: 'Tech' }],
		}));
		const context = mockListContext(authentication, httpRequestWithAuthentication);

		const result = await getFolders.call(context);

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			credentialName,
			expect.objectContaining({
				method: 'GET',
				url: 'https://cloud.example.com/index.php/apps/news/api/v1-3/folders',
			}),
		);
		expect(result.results).toEqual([{ name: 'Tech', value: '1' }]);
	});

	it('scrubs OAuth2 secrets from picker errors', async () => {
		const httpRequestWithAuthentication = vi.fn(async () => {
			throw new Error(
				`request failed with ${OAUTH2_RAW.oauthTokenData.access_token} ` +
					`${OAUTH2_RAW.oauthTokenData.refresh_token} ${OAUTH2_RAW.clientSecret}`,
			);
		});
		const context = mockListContext('oAuth2', httpRequestWithAuthentication);

		const error = await getFolders.call(context).catch((err: unknown) => err);
		const message = error instanceof Error ? error.message : String(error);

		expect(message).toContain('[REDACTED]');
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.access_token);
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.refresh_token);
		expect(message).not.toContain(OAUTH2_RAW.clientSecret);
	});
});
