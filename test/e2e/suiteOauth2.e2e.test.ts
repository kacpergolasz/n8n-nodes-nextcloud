/* eslint-disable @n8n/community-nodes/no-hardcoded-secrets -- dev-only e2e harness, never published (package files: dist) */
import { inject } from 'vitest';

import { type Session, waitFor } from './http';
import {
	callWebhook,
	createAndPublish,
	createApiKey,
	deleteWorkflow,
	describeFailure,
	type Execution,
	exportCredentialData,
	latestExecution,
	login,
} from './n8n';
import {
	addOAuthClient,
	deleteOAuthClient,
	grantConsent,
	type OAuthClient,
	revokeTokens,
} from './nextcloud';

/**
 * Live verification for Files, Deck and News with the shared OAuth2 credential
 * (Phase 4 of context/changes/oauth2-for-files-deck-and-news): one representative
 * operation per app under OAuth2, Basic Auth unchanged, and secret leak checks.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');

const NC_INTERNAL = 'http://nextcloud';
const ADMIN = { user: 'admin', password: 'e2e-admin-password' };
const REDIRECT_URI = `${n8nUrl}/rest/oauth2-credential/callback`;
const runId = Date.now().toString(36);

type Auth = 'basicAuth' | 'oAuth2';
type Credential = { id: string; name: string };
type Locator = { __rl: true; value: string; mode: 'id' | 'list'; cachedResultName?: string };

function locator(value: string, mode: 'id' | 'list' = 'id', cachedResultName?: string): Locator {
	return { __rl: true, value, mode, ...(cachedResultName ? { cachedResultName } : {}) };
}

function appNode(
	name: string,
	type: string,
	auth: Auth,
	credential: Credential,
	parameters: Record<string, unknown>,
	position: number,
) {
	return {
		id: crypto.randomUUID(),
		name,
		type,
		typeVersion: 1,
		position: [position, 0],
		parameters: { authentication: auth, ...parameters },
		credentials: { [auth === 'oAuth2' ? 'nextcloudOAuth2Api' : 'nextcloudApi']: credential },
	};
}

/** Webhook -> nodes, chained in order, answering with the last node. */
function chain(name: string, nodes: Array<{ name: string }>) {
	const path = `e2e-${name}-${runId}`;
	const webhook = {
		id: crypto.randomUUID(),
		name: 'Webhook',
		type: 'n8n-nodes-base.webhook',
		typeVersion: 2,
		position: [0, 0],
		webhookId: crypto.randomUUID(),
		parameters: { httpMethod: 'POST', path, responseMode: 'lastNode', options: {} },
	};
	const order = ['Webhook', ...nodes.map((n) => n.name)];
	const connections = Object.fromEntries(
		order
			.slice(0, -1)
			.map((from, i) => [from, { main: [[{ node: order[i + 1], type: 'main', index: 0 }]] }]),
	);
	return {
		workflow: { name: `E2E/${name}-${runId}`, nodes: [webhook, ...nodes], connections },
		path,
	};
}

/** Output items per node of an execution. */
function outputs(execution: Execution): Record<string, Array<Record<string, unknown>>> {
	return Object.fromEntries(
		Object.entries(execution.data.resultData.runData).map(([node, runs]) => [
			node,
			runs[0]?.data?.main?.[0]?.map((item) => item.json) ?? [],
		]),
	);
}

interface RunResult {
	status: number;
	body: string;
	execution: Execution;
	out: Record<string, Array<Record<string, unknown>>>;
}

describe('Suite action nodes with the shared OAuth2 credential (live n8n + Nextcloud)', () => {
	let n8n: Session;
	let apiKey: string;
	let oauth: Credential;
	let basic: Credential;
	let client: OAuthClient;
	let clientName: string;
	let accessToken: string;
	/** Client secret, access token, refresh token: filled in by the consent step. */
	let secrets: string[] = [];

	async function run(
		workflow: { name: string; nodes: unknown[]; connections: unknown },
		path: string,
	): Promise<RunResult> {
		const { id } = await createAndPublish(n8n, workflow);
		try {
			const { status, body } = await callWebhook(n8nUrl, path);
			const execution = await latestExecution(n8nUrl, apiKey, id);
			return { status, body, execution, out: outputs(execution) };
		} finally {
			await deleteWorkflow(n8n, id);
		}
	}

	/** Which known secrets appear in the given texts (by position, never by value). */
	function leakedSecrets(...texts: string[]): number[] {
		if (secrets.length < 3) throw new Error('no secrets known: the consent step did not complete');
		return secrets.flatMap((secret, index) =>
			texts.some((text) => text.includes(secret)) ? [index] : [],
		);
	}

	beforeAll(async () => {
		n8n = await login(n8nUrl);
		apiKey = await createApiKey(n8n);

		clientName = `e2e-suite-${runId}`;
		client = addOAuthClient(clientName, REDIRECT_URI);
		const create = async (type: string, name: string, data: Record<string, unknown>) =>
			(await n8n.json<{ data: Credential }>('/rest/credentials', 'POST', { name, type, data }))
				.data;

		oauth = await create('nextcloudOAuth2Api', `Nextcloud OAuth2 suite ${runId}`, {
			baseUrl: NC_INTERNAL,
			username: ADMIN.user,
			clientId: client.clientId,
			clientSecret: client.clientSecret,
			grantType: 'authorizationCode',
			authUrl: `${NC_INTERNAL}/apps/oauth2/authorize`,
			accessTokenUrl: `${NC_INTERNAL}/apps/oauth2/api/v1/token`,
			scope: '',
			authQueryParameters: '',
			authentication: 'body',
			sendAdditionalBodyProperties: false,
			additionalBodyProperties: '{}',
		});
		basic = await create('nextcloudApi', `Nextcloud Basic suite ${runId}`, {
			baseUrl: NC_INTERNAL,
			username: ADMIN.user,
			appPassword: ADMIN.password,
		});

		const { data: authorizeUrl } = await n8n.json<{ data: string }>(
			`/rest/oauth2-credential/auth?id=${oauth.id}`,
		);
		const redirect = await grantConsent(authorizeUrl, nextcloudUrl, ADMIN.user, ADMIN.password);
		const callback = await n8n.request(redirect.replace(/^https?:\/\/[^/]+/, ''));
		if (callback.status >= 400) {
			throw new Error(`OAuth callback failed: ${callback.status} ${await callback.text()}`);
		}

		const stored = exportCredentialData(oauth.id) as {
			clientSecret: string;
			oauthTokenData?: { access_token?: string; refresh_token?: string };
		};
		accessToken = stored.oauthTokenData?.access_token ?? '';
		secrets = [
			stored.clientSecret,
			stored.oauthTokenData?.access_token ?? '',
			stored.oauthTokenData?.refresh_token ?? '',
		].filter(Boolean);
	});

	describe('Files under OAuth2', () => {
		const folderPath = `/e2e-oauth2-${runId}`;
		let result: RunResult;
		let picker: Array<{ name: string; value: string }>;

		beforeAll(async () => {
			const { workflow, path } = chain('files-oauth2', [
				appNode(
					'Create',
					'CUSTOM.nextcloudFiles',
					'oAuth2',
					oauth,
					{
						resource: 'folder',
						operation: 'create',
						path: locator(folderPath),
					},
					220,
				),
				appNode(
					'List',
					'CUSTOM.nextcloudFiles',
					'oAuth2',
					oauth,
					{
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: true,
					},
					440,
				),
			]);
			result = await run(workflow, path);

			const response = await n8n.json<{ data: { results: typeof picker } }>(
				'/rest/dynamic-node-parameters/resource-locator-results',
				'POST',
				{
					path: 'path',
					methodName: 'getFolders',
					nodeTypeAndVersion: { name: 'CUSTOM.nextcloudFiles', version: 1 },
					currentNodeParameters: {
						authentication: 'oAuth2',
						resource: 'folder',
						operation: 'list',
					},
					credentials: { nextcloudOAuth2Api: oauth },
				},
			);
			picker = response.data.results;
		});

		it('should finish the workflow when create and list use OAuth2', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should report the folder as created when Create runs', () => {
			expect(result.out.Create[0]).toMatchObject({ path: folderPath, created: true });
		});

		it('should include the new folder when List reads the root under OAuth2', () => {
			expect(result.out.List.map((entry) => entry.path)).toContain(folderPath);
		});

		it('should list the new folder through the getFolders picker under OAuth2', () => {
			expect(picker.map((option) => option.value)).toContain(folderPath);
		});

		it('should not expose tokens or the client secret when the run is recorded', () => {
			expect(leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});

	describe('Files under Basic Auth', () => {
		const folderPath = `/e2e-basic-${runId}`;
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = chain('files-basic', [
				appNode(
					'Create',
					'CUSTOM.nextcloudFiles',
					'basicAuth',
					basic,
					{
						resource: 'folder',
						operation: 'create',
						path: locator(folderPath),
					},
					220,
				),
				appNode(
					'List',
					'CUSTOM.nextcloudFiles',
					'basicAuth',
					basic,
					{
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: true,
					},
					440,
				),
			]);
			result = await run(workflow, path);
		});

		it('should finish the workflow when create and list use Basic Auth', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should include the new folder when List reads the root under Basic Auth', () => {
			expect(result.out.List.map((entry) => entry.path)).toContain(folderPath);
		});
	});

	describe('Deck under OAuth2', () => {
		const title = `E2E Deck OAuth2 ${runId}`;
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = chain('deck-oauth2', [
				appNode(
					'Create board',
					'CUSTOM.nextcloudDeck',
					'oAuth2',
					oauth,
					{
						resource: 'board',
						operation: 'create',
						title,
						hexColor: '#0082c9',
					},
					220,
				),
				appNode(
					'Get board',
					'CUSTOM.nextcloudDeck',
					'oAuth2',
					oauth,
					{
						resource: 'board',
						operation: 'get',
						board: locator('={{ $json.id }}'),
					},
					440,
				),
			]);
			result = await run(workflow, path);
		});

		it('should finish the workflow when create and get use OAuth2', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should return the new board when Create runs', () => {
			expect(result.out['Create board'][0]).toMatchObject({ title });
		});

		it('should return the stored board when Get reads it back', () => {
			expect(result.out['Get board']?.[0]).toMatchObject({
				id: result.out['Create board'][0]?.id,
				title,
			});
		});

		it('should not expose tokens or the client secret when the run is recorded', () => {
			expect(leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});

	describe('Deck under Basic Auth', () => {
		const title = `E2E Deck Basic ${runId}`;
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = chain('deck-basic', [
				appNode(
					'Create board',
					'CUSTOM.nextcloudDeck',
					'basicAuth',
					basic,
					{
						resource: 'board',
						operation: 'create',
						title,
						hexColor: '#0082c9',
					},
					220,
				),
				appNode(
					'Get board',
					'CUSTOM.nextcloudDeck',
					'basicAuth',
					basic,
					{
						resource: 'board',
						operation: 'get',
						board: locator('={{ $json.id }}'),
					},
					440,
				),
			]);
			result = await run(workflow, path);
		});

		it('should finish the workflow when create and get use Basic Auth', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should return the stored board when Get reads it back under Basic Auth', () => {
			expect(result.out['Get board']?.[0]).toMatchObject({ title });
		});
	});

	describe('News under OAuth2', () => {
		const folderName = `E2E News OAuth2 ${runId}`;
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = chain('news-oauth2', [
				appNode(
					'Create folder',
					'CUSTOM.nextcloudNews',
					'oAuth2',
					oauth,
					{
						resource: 'folder',
						operation: 'create',
						name: folderName,
					},
					220,
				),
				appNode(
					'Get Many',
					'CUSTOM.nextcloudNews',
					'oAuth2',
					oauth,
					{
						resource: 'folder',
						operation: 'getAll',
						returnAll: true,
					},
					440,
				),
			]);
			result = await run(workflow, path);
		});

		it('should finish the workflow when create and list use OAuth2', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should return the new folder when Create runs', () => {
			expect(result.out['Create folder'][0]).toMatchObject({ name: folderName });
		});

		it('should include the new folder when Get Many lists folders under OAuth2', () => {
			expect((result.out['Get Many'] ?? []).map((folder) => folder.name)).toContain(folderName);
		});

		it('should not expose tokens or the client secret when the run is recorded', () => {
			expect(leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});

	describe('News under Basic Auth', () => {
		const folderName = `E2E News Basic ${runId}`;
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = chain('news-basic', [
				appNode(
					'Create folder',
					'CUSTOM.nextcloudNews',
					'basicAuth',
					basic,
					{
						resource: 'folder',
						operation: 'create',
						name: folderName,
					},
					220,
				),
				appNode(
					'Get Many',
					'CUSTOM.nextcloudNews',
					'basicAuth',
					basic,
					{
						resource: 'folder',
						operation: 'getAll',
						returnAll: true,
					},
					440,
				),
			]);
			result = await run(workflow, path);
		});

		it('should finish the workflow when create and list use Basic Auth', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should include the new folder when Get Many lists folders under Basic Auth', () => {
			expect((result.out['Get Many'] ?? []).map((folder) => folder.name)).toContain(folderName);
		});
	});

	describe('an authentication failure with OAuth2: token and client are revoked in Nextcloud', () => {
		let revoked: number;
		let result: RunResult;

		beforeAll(async () => {
			// Last group on purpose: this kills the access token the others rely on.
			// The token alone is not enough: n8n would refresh it silently and succeed.
			// Re-read the stored token in case n8n refreshed it during earlier runs.
			const current = exportCredentialData(oauth.id) as {
				clientSecret: string;
				oauthTokenData?: { access_token?: string; refresh_token?: string };
			};
			accessToken = current.oauthTokenData?.access_token ?? accessToken;
			secrets = [
				...new Set([
					...secrets,
					current.clientSecret,
					current.oauthTokenData?.access_token ?? '',
					current.oauthTokenData?.refresh_token ?? '',
				]),
			].filter(Boolean);
			revoked = revokeTokens(ADMIN.user, clientName);
			deleteOAuthClient(client.id);
			// Nextcloud caches validated tokens briefly: wait until it really answers 401.
			await waitFor(
				'Nextcloud to reject the revoked token',
				async () =>
					(
						await fetch(`${nextcloudUrl}/remote.php/dav/`, {
							method: 'PROPFIND',
							headers: { authorization: `Bearer ${accessToken}` },
						})
					).status === 401,
				60_000,
				1_000,
			);
			const { workflow, path } = chain('files-oauth2-revoked', [
				appNode(
					'List',
					'CUSTOM.nextcloudFiles',
					'oAuth2',
					oauth,
					{
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: true,
					},
					220,
				),
			]);
			result = await run(workflow, path);
		});

		it('should have revoked the token in Nextcloud when the group starts', () => {
			expect(revoked).toBeGreaterThan(0);
		});

		it('should fail the workflow when Nextcloud rejects the token and the refresh', () => {
			expect(result.status, describeFailure(result.execution)).toBe(500);
		});

		it('should report the rejected OAuth request when the refresh is refused', () => {
			expect(describeFailure(result.execution)).toMatch(
				/malformed|invalid|unauthori[sz]ed|401/i,
			);
		});

		it('should not expose tokens or the client secret when the token is rejected', () => {
			expect(leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});
});
