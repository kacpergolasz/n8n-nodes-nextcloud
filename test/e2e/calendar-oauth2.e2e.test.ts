/* eslint-disable @n8n/community-nodes/no-hardcoded-secrets -- dev-only e2e harness, never published (package files: dist) */
import { inject } from 'vitest';

import { Session, waitFor } from './http';
import {
	callWebhook,
	createAndPublish,
	createApiKey,
	deleteWorkflow,
	describeFailure,
	type Execution,
	exportCredentialData,
	latestExecution,
} from './n8n';
import {
	addOAuthClient,
	deleteOAuthClient,
	grantConsent,
	type OAuthClient,
	revokeTokens,
} from './nextcloud';

/**
 * Live verification of the shared OAuth2 credential (plan rows 3.2-3.6 of
 * context/changes/shared-oauth2-credential). Needs the stack from compose.yml,
 * which globalSetup starts. Row 2.6 (picker per auth mode) is a unit test:
 * nodes/NextcloudCalendar/test/authWiring.test.ts.
 */
const { n8nUrl, nextcloudUrl, n8nCookies } = inject('e2e');

// What n8n (inside the compose network) calls Nextcloud, vs. what this runner can reach.
const NC_INTERNAL = 'http://nextcloud';
const ADMIN = { user: 'admin', password: 'e2e-admin-password' };
const REDIRECT_URI = `${n8nUrl}/rest/oauth2-credential/callback`;

const runId = Date.now().toString(36);

type Auth = 'basicAuth' | 'oAuth2';
type Credential = { id: string; name: string };
type Calendar = { __rl: true; value: string; mode: 'id' | 'list'; cachedResultName?: string };

function calendarNode(
	name: string,
	auth: Auth,
	credential: Credential,
	parameters: Record<string, unknown>,
	position: number,
) {
	return {
		id: crypto.randomUUID(),
		name,
		type: 'CUSTOM.nextcloudCalendar',
		typeVersion: 1,
		position: [position, 0],
		parameters: {
			authentication: auth,
			resource: 'event',
			calendar: { __rl: true, value: 'personal', mode: 'id' } satisfies Calendar,
			...parameters,
		},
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

function crudWorkflow(name: string, auth: Auth, credential: Credential) {
	return chain(name, [
		calendarNode(
			'Create',
			auth,
			credential,
			{
				operation: 'create',
				summary: `e2e ${name} ${runId}`,
				start: '2030-06-15T10:00:00Z',
				end: '2030-06-15T10:30:00Z',
				description: '',
				location: 'e2e',
			},
			220,
		),
		calendarNode(
			'Get',
			auth,
			credential,
			{ operation: 'get', eventId: '={{ $json.eventId }}' },
			440,
		),
		calendarNode(
			'Update',
			auth,
			credential,
			{
				operation: 'update',
				eventId: '={{ $json.eventId }}',
				updateFields: { summary: `e2e ${name} ${runId} updated` },
			},
			660,
		),
		calendarNode('Get Many', auth, credential, { operation: 'getAll', returnAll: true }, 880),
		{
			// Get Many also returns Nextcloud's seeded welcome event: delete only once.
			...calendarNode(
				'Delete',
				auth,
				credential,
				{
					operation: 'delete',
					eventId: `={{ $('Create').first().json.eventId }}`,
				},
				1100,
			),
			executeOnce: true,
		},
	]);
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

describe('Nextcloud Calendar with the OAuth2 credential (live n8n + Nextcloud)', () => {
	let n8n: Session;
	let apiKey: string;
	let oauth: Credential;
	let basic: Credential;
	let client: OAuthClient;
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
		n8n = new Session(n8nUrl, n8nCookies);
		apiKey = await createApiKey(n8n);

		client = addOAuthClient(`e2e-${runId}`, REDIRECT_URI);
		const create = async (type: string, name: string, data: Record<string, unknown>) =>
			(await n8n.json<{ data: Credential }>('/rest/credentials', 'POST', { name, type, data }))
				.data;

		oauth = await create('nextcloudOAuth2Api', `Nextcloud OAuth2 ${runId}`, {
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
		basic = await create('nextcloudApi', `Nextcloud Basic ${runId}`, {
			baseUrl: NC_INTERNAL,
			username: ADMIN.user,
			appPassword: ADMIN.password,
		});
	});

	describe('3.2 consent: the user grants access in Nextcloud', () => {
		let redirect: string;
		let callbackStatus: number;
		let stored: {
			clientSecret: string;
			oauthTokenData?: { access_token?: string; refresh_token?: string };
		};

		beforeAll(async () => {
			const { data: authorizeUrl } = await n8n.json<{ data: string }>(
				`/rest/oauth2-credential/auth?id=${oauth.id}`,
			);
			redirect = await grantConsent(authorizeUrl, nextcloudUrl, ADMIN.user, ADMIN.password);
			callbackStatus = (await n8n.request(redirect.replace(/^https?:\/\/[^/]+/, ''))).status;

			// The REST API redacts the token, so read it where n8n keeps it.
			stored = exportCredentialData(oauth.id) as typeof stored;
			accessToken = stored.oauthTokenData?.access_token ?? '';
			secrets = [
				stored.clientSecret,
				stored.oauthTokenData?.access_token ?? '',
				stored.oauthTokenData?.refresh_token ?? '',
			].filter(Boolean);
		});

		it('should send the browser back to n8n with a code when access is granted', () => {
			expect(redirect).toMatch(/\/rest\/oauth2-credential\/callback\?.*code=/);
		});

		it('should accept the callback when n8n receives the code', () => {
			expect(callbackStatus).toBeLessThan(400);
		});

		it('should store an access token when the callback succeeds', () => {
			expect(stored.oauthTokenData?.access_token).toBeTruthy();
		});
	});

	describe('3.3 Calendar operations run with OAuth2', () => {
		let result: RunResult;
		let eventId: string;

		beforeAll(async () => {
			const { workflow, path } = crudWorkflow('oauth2-crud', 'oAuth2', oauth);
			result = await run(workflow, path);
			eventId = String(result.out.Create?.[0]?.eventId);
		});

		it('should finish the workflow when every operation uses OAuth2', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should return the new event id when Create runs', () => {
			expect(result.out.Create[0]).toMatchObject({ created: true, calendarId: 'personal' });
		});

		it('should return the stored summary when Get reads the event back', () => {
			expect(result.out.Get[0]).toMatchObject({ eventId, summary: `e2e oauth2-crud ${runId}` });
		});

		it('should report the event as updated when Update changes the summary', () => {
			expect(result.out.Update[0]).toMatchObject({ eventId, updated: true });
		});

		it('should include the new event when Get Many lists the calendar', () => {
			expect(result.out['Get Many'].map((e) => e.eventId)).toContain(eventId);
		});

		it('should report the event as deleted when Delete runs', () => {
			expect(result.out.Delete[0]).toMatchObject({ eventId, deleted: true });
		});

		it('should not expose tokens or the client secret when the run is recorded', () => {
			expect(leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});

	describe('3.4 calendar picker with OAuth2', () => {
		let calendars: Array<{ name: string; value: string }>;
		let listModeRun: RunResult;

		beforeAll(async () => {
			const response = await n8n.json<{ data: { results: typeof calendars } }>(
				'/rest/dynamic-node-parameters/resource-locator-results',
				'POST',
				{
					path: 'calendar',
					methodName: 'getCalendars',
					nodeTypeAndVersion: { name: 'CUSTOM.nextcloudCalendar', version: 1 },
					currentNodeParameters: {
						authentication: 'oAuth2',
						resource: 'event',
						operation: 'getAll',
					},
					credentials: { nextcloudOAuth2Api: oauth },
				},
			);
			calendars = response.data.results;

			// Select the calendar the way the picker stores it (list mode).
			const personal = calendars.find((c) => c.name === 'Personal');
			const { workflow, path } = chain('oauth2-list-mode', [
				calendarNode(
					'Get Many',
					'oAuth2',
					oauth,
					{
						operation: 'getAll',
						returnAll: true,
						calendar: {
							__rl: true,
							value: personal?.value ?? '',
							mode: 'list',
							cachedResultName: 'Personal',
						},
					},
					220,
				),
			]);
			listModeRun = await run(workflow, path);
		});

		it('should list the Personal calendar when the picker runs with OAuth2', () => {
			expect(calendars.map((c) => c.name)).toContain('Personal');
		});

		it('should run the node when the calendar is chosen in list mode', () => {
			expect(listModeRun.status, describeFailure(listModeRun.execution)).toBe(200);
		});
	});

	describe('3.5 Basic Auth on the same node', () => {
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = crudWorkflow('basic-crud', 'basicAuth', basic);
			result = await run(workflow, path);
		});

		it('should finish the workflow when every operation uses Basic Auth', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should return the stored summary when Get reads the event back', () => {
			expect(result.out.Get[0]).toMatchObject({ summary: `e2e basic-crud ${runId}` });
		});

		it('should report the event as deleted when Delete runs', () => {
			expect(result.out.Delete[0]).toMatchObject({ deleted: true });
		});
	});

	describe('3.6 a failing operation with OAuth2', () => {
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = chain('oauth2-error', [
				calendarNode(
					'Delete missing',
					'oAuth2',
					oauth,
					{
						operation: 'delete',
						eventId: `does-not-exist-${runId}`,
					},
					220,
				),
			]);
			result = await run(workflow, path);
		});

		it('should fail the workflow when the event does not exist', () => {
			expect(result.status).toBe(500);
		});

		it('should explain that the event was not found when the node fails', () => {
			expect(describeFailure(result.execution)).toMatch(/not found|404/i);
		});

		it('should not expose tokens or the client secret when the node fails', () => {
			expect(leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});

	describe('3.6 an authentication failure with OAuth2: token and client are revoked in Nextcloud', () => {
		let revoked: number;
		let result: RunResult;

		beforeAll(async () => {
			// Last group on purpose: this kills the access token the others rely on.
			// The token alone is not enough: n8n would refresh it silently and succeed.
			revoked = revokeTokens(ADMIN.user, `e2e-${runId}`);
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
			const { workflow, path } = chain('oauth2-revoked', [
				calendarNode('Get Many', 'oAuth2', oauth, { operation: 'getAll', returnAll: true }, 220),
			]);
			result = await run(workflow, path);
		});

		it('should have revoked the token in Nextcloud when the group starts', () => {
			expect(revoked).toBeGreaterThan(0);
		});

		it('should fail the workflow when Nextcloud rejects the token and the refresh', () => {
			expect(result.status).toBe(500);
		});

		it('should report the rejected OAuth request when the refresh is refused', () => {
			expect(describeFailure(result.execution)).toMatch(/malformed|invalid|unauthori[sz]ed|401/i);
		});

		it('should not expose tokens or the client secret when the token is rejected', () => {
			expect(leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});
});
