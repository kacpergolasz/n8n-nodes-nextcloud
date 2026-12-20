import type { IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';

import {
	buildPathListSearchCacheKey,
	clearPathListSearchCache,
	getCredentials,
	nextcloudRequest,
} from '../GenericFunctions';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudFiles } from '../NextcloudFiles.node';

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

const FOLDER_LISTING_XML = `<?xml version="1.0" encoding="utf-8" ?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/remote.php/dav/files/alice/Documents/</d:href>
    <d:propstat>
      <d:prop>
        <d:resourcetype><d:collection/></d:resourcetype>
      </d:prop>
    </d:propstat>
  </d:response>
</d:multistatus>`;

function rawCredentialsFor(credentialName: string) {
	return credentialName === 'nextcloudOAuth2Api' ? OAUTH2_RAW : BASIC_RAW;
}

describe('NextcloudFiles authentication wiring', () => {
	const { description } = new NextcloudFiles();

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

describe('NextcloudFiles credential resolution', () => {
	function mockContext(authentication: string) {
		const httpRequestWithAuthentication = vi.fn(async () => 'ok');
		const getCredentialsMock = vi.fn(async (credentialName: string) =>
			rawCredentialsFor(credentialName),
		);
		const context = {
			getNodeParameter: vi.fn((name: string, _index: number, defaultValue?: string) =>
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

		await nextcloudRequest(context, 'PROPFIND', 'https://cloud.example.com/remote.php/dav/');

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			credentialName,
			expect.objectContaining({ method: 'PROPFIND' }),
		);
	});

	it('prefers an explicitly passed credential name', async () => {
		const { context, httpRequestWithAuthentication } = mockContext('basicAuth');

		await nextcloudRequest(
			context,
			'GET',
			'https://cloud.example.com/x',
			undefined,
			undefined,
			undefined,
			'nextcloudOAuth2Api',
		);

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			'nextcloudOAuth2Api',
			expect.anything(),
		);
	});
});

describe('Nextcloud Files trigger compatibility', () => {
	it('uses nextcloudApi when the context has no authentication parameter', async () => {
		const httpRequestWithAuthentication = vi.fn(async () => 'ok');
		const getCredentialsMock = vi.fn(async (credentialName: string) =>
			rawCredentialsFor(credentialName),
		);
		const context = {
			getNodeParameter: vi.fn((name: string, _index: number, defaultValue?: unknown) =>
				name === 'authentication' ? defaultValue : undefined,
			),
			getCredentials: getCredentialsMock,
			helpers: { httpRequestWithAuthentication },
		} as unknown as IExecuteFunctions;

		const credentials = await getCredentials(context);
		await nextcloudRequest(context, 'PROPFIND', 'https://cloud.example.com/remote.php/dav/');

		expect(getCredentialsMock).toHaveBeenCalledWith('nextcloudApi');
		expect(credentials).toMatchObject({
			authentication: 'basicAuth',
			credentialName: 'nextcloudApi',
		});
		expect(httpRequestWithAuthentication).toHaveBeenCalledWith('nextcloudApi', expect.anything());
	});
});

describe('Nextcloud Files OAuth2 error boundary', () => {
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
				if (name === 'operation') return 'delete';
				if (name === 'path') return '/Documents';
				return defaultValue;
			},
			getCredentials: vi.fn(async (credentialName: string) => rawCredentialsFor(credentialName)),
			helpers: { httpRequestWithAuthentication },
			continueOnFail: () => true,
			getNode: () => ({
				name: 'NextcloudFiles',
				type: 'nextcloudFiles',
				typeVersion: 1,
				position: [0, 0],
				parameters: {},
			}),
		} as unknown as IExecuteFunctions;

		const [output] = await new NextcloudFiles().execute.call(context);
		const message = String(output[0].json.error);

		expect(message).toContain('[REDACTED]');
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.access_token);
		expect(message).not.toContain(OAUTH2_RAW.oauthTokenData.refresh_token);
		expect(message).not.toContain(OAUTH2_RAW.clientSecret);
	});
});

describe('Nextcloud Files getFolders picker', () => {
	function mockListContext(
		authentication: string,
		httpRequestWithAuthentication: ReturnType<typeof vi.fn>,
	) {
		return {
			getNodeParameter: vi.fn((name: string, _index?: number, defaultValue?: unknown) => {
				if (name === 'authentication') return authentication;
				if (name === 'resource') return 'folder';
				if (name === 'operation') return 'create';
				return defaultValue;
			}),
			getCredentials: vi.fn(async (credentialName: string) => rawCredentialsFor(credentialName)),
			getNode: () => ({
				name: 'NextcloudFiles',
				type: 'nextcloudFiles',
				typeVersion: 1,
				position: [0, 0],
				parameters: {},
			}),
			helpers: { httpRequestWithAuthentication },
		} as unknown as ILoadOptionsFunctions;
	}

	beforeEach(() => {
		clearPathListSearchCache();
	});

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
	])('lists folders with %s using %s', async (authentication, credentialName) => {
		const httpRequestWithAuthentication = vi.fn(async () => FOLDER_LISTING_XML);
		const context = mockListContext(authentication, httpRequestWithAuthentication);

		const result = await getFolders.call(context);

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			credentialName,
			expect.objectContaining({ method: 'PROPFIND' }),
		);
		expect(result.results).toEqual([{ name: '📁 Documents', value: '/Documents' }]);
	});

	it('keeps Basic and OAuth2 results in separate cache entries', () => {
		const basicKey = buildPathListSearchCacheKey(
			{
				authentication: 'basicAuth',
				credentialName: 'nextcloudApi',
				baseUrl: 'https://cloud.example.com',
				username: 'alice',
				appPassword: 'secret',
			},
			'folder',
			'create',
			'docs',
		);
		const oauthKey = buildPathListSearchCacheKey(
			{
				authentication: 'oAuth2',
				credentialName: 'nextcloudOAuth2Api',
				baseUrl: 'https://cloud.example.com',
				username: 'alice',
				clientSecret: 'secret',
				accessToken: 'token',
				refreshToken: 'refresh',
			},
			'folder',
			'create',
			'docs',
		);

		expect(basicKey).not.toBe(oauthKey);
	});
});
