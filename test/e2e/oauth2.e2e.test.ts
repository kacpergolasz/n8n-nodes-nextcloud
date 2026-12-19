import { inject } from 'vitest';

import type { Session } from './http';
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
import { addOAuthClient, grantConsent } from './nextcloud';

/**
 * Live verification of the shared OAuth2 credential (plan rows 3.2-3.6 of
 * context/changes/shared-oauth2-credential). Needs the stack from compose.yml,
 * which globalSetup starts. Row 2.6 (picker per auth mode) is a unit test:
 * nodes/NextcloudCalendar/test/authWiring.test.ts.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');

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

describe('Nextcloud Calendar: OAuth2 credential, live', () => {
	let n8n: Session;
	let apiKey: string;
	let oauth: Credential;
	let basic: Credential;
	let secrets: string[] = [];

	async function run(
		workflow: { name: string; nodes: unknown[]; connections: unknown },
		path: string,
	) {
		const { id } = await createAndPublish(n8n, workflow);
		try {
			const { status, body } = await callWebhook(n8nUrl, path);
			const execution = await latestExecution(n8nUrl, apiKey, id);
			return { status, body, execution, out: outputs(execution) };
		} finally {
			await deleteWorkflow(n8n, id);
		}
	}

	function expectNoSecrets(label: string, ...texts: string[]) {
		expect(secrets.length, 'secrets are known (3.2 ran)').toBeGreaterThan(0);
		for (const text of texts) {
			for (const secret of secrets) {
				expect(text.includes(secret), `${label} leaks a secret`).toBe(false);
			}
		}
	}

	beforeAll(async () => {
		n8n = await login(n8nUrl);
		apiKey = await createApiKey(n8n);

		const client = addOAuthClient(`e2e-${runId}`, REDIRECT_URI);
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

	it('3.2 consent completes and n8n stores the token', async () => {
		const { data: authorizeUrl } = await n8n.json<{ data: string }>(
			`/rest/oauth2-credential/auth?id=${oauth.id}`,
		);
		const redirect = await grantConsent(authorizeUrl, nextcloudUrl, ADMIN.user, ADMIN.password);
		const callback = await n8n.request(redirect.replace(/^https?:\/\/[^/]+/, ''));
		expect(callback.status).toBeLessThan(400);

		// The REST API redacts the token, so read it where n8n keeps it: the secrets for 3.3-3.6.
		const data = exportCredentialData(oauth.id) as {
			clientSecret: string;
			oauthTokenData?: { access_token?: string; refresh_token?: string };
		};
		expect(data.oauthTokenData?.access_token).toBeTruthy();
		secrets = [data.clientSecret, data.oauthTokenData!.access_token!];
		if (data.oauthTokenData?.refresh_token) secrets.push(data.oauthTokenData.refresh_token);
	});

	it('3.3 Create / Get / Get Many / Update / Delete give useful items, without secrets', async () => {
		const { workflow, path } = crudWorkflow('oauth2-crud', 'oAuth2', oauth);
		const { status, body, execution, out } = await run(workflow, path);

		expect(status, describeFailure(execution)).toBe(200);
		const eventId = out.Create[0].eventId as string;
		expect(out.Create[0]).toMatchObject({ created: true, calendarId: 'personal', userId: 'admin' });
		expect(out.Get[0]).toMatchObject({ eventId, summary: `e2e oauth2-crud ${runId}` });
		expect(out.Update[0]).toMatchObject({ eventId, updated: true });
		expect(out['Get Many'].map((e) => e.eventId)).toContain(eventId);
		expect(out.Delete[0]).toMatchObject({ eventId, deleted: true });

		expectNoSecrets('CRUD run', body, JSON.stringify(execution));
	});

	it('3.4 the calendar picker lists calendars under OAuth2, in list and id mode', async () => {
		const result = await n8n.json<{ data: { results: Array<{ name: string; value: string }> } }>(
			'/rest/dynamic-node-parameters/resource-locator-results',
			'POST',
			{
				path: 'calendar',
				methodName: 'getCalendars',
				nodeTypeAndVersion: { name: 'CUSTOM.nextcloudCalendar', version: 1 },
				currentNodeParameters: { authentication: 'oAuth2', resource: 'event', operation: 'getAll' },
				credentials: { nextcloudOAuth2Api: oauth },
			},
		);
		const personal = result.data.results.find((c) => c.name === 'Personal');
		expect(personal, JSON.stringify(result.data.results)).toBeDefined();

		// The same calendar selected the way the picker stores it (list mode).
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
						value: personal!.value,
						mode: 'list',
						cachedResultName: 'Personal',
					},
				},
				220,
			),
		]);
		const { status, execution } = await run(workflow, path);
		expect(status, describeFailure(execution)).toBe(200);
	});

	it('3.5 Basic Auth still works on the same node', async () => {
		const { workflow, path } = crudWorkflow('basic-crud', 'basicAuth', basic);
		const { status, execution, out } = await run(workflow, path);

		expect(status, describeFailure(execution)).toBe(200);
		expect(out.Get[0]).toMatchObject({ summary: `e2e basic-crud ${runId}` });
		expect(out.Delete[0]).toMatchObject({ deleted: true });
	});

	it('3.6 an error under OAuth2 does not expose tokens or the client secret', async () => {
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
		const { status, body, execution } = await run(workflow, path);

		expect(status).toBe(500);
		expect(describeFailure(execution)).toMatch(/not found|404/i);
		expectNoSecrets('error run', body, JSON.stringify(execution));
	});
});
