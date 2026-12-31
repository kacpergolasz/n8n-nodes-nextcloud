/* eslint-disable @n8n/community-nodes/no-hardcoded-secrets -- dev-only e2e harness, never published (package files: dist) */
import { inject } from 'vitest';

import { Session, waitFor } from './http';
import {
	callWebhook,
	createAndPublish,
	createApiKey,
	deleteWorkflow,
	type Execution,
	exportCredentialData,
	latestExecution,
} from './n8n';
import { addOAuthClient, grantConsent, type OAuthClient } from './nextcloud';

export const NC_INTERNAL = 'http://nextcloud';
export const ADMIN = { user: 'admin', password: 'e2e-admin-password' };

export type Auth = 'basicAuth' | 'oAuth2';
export type Credential = { id: string; name: string };
export type Locator = {
	__rl: true;
	value: string;
	mode: 'id' | 'list';
	cachedResultName?: string;
};

export function locator(
	value: string,
	mode: 'id' | 'list' = 'id',
	cachedResultName?: string,
): Locator {
	return { __rl: true, value, mode, ...(cachedResultName ? { cachedResultName } : {}) };
}

export function appNode(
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

/** Polling trigger node, polling every minute (n8n's minimum interval). */
export function triggerNode(
	name: string,
	type: string,
	auth: Auth,
	credential: Credential,
	parameters: Record<string, unknown>,
	position: number,
) {
	return appNode(
		name,
		type,
		auth,
		credential,
		{ pollTimes: { item: [{ mode: 'everyMinute' }] }, ...parameters },
		position,
	);
}

/** Webhook -> nodes, chained in order, answering with the last node. */
export function chain(name: string, nodes: Array<{ name: string }>) {
	const path = `e2e-${name}-${Date.now().toString(36)}`;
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
		workflow: {
			name: `E2E/${name}-${Date.now().toString(36)}`,
			nodes: [webhook, ...nodes],
			connections,
		},
		path,
	};
}

/** Output items per node of an execution. */
export function outputs(execution: Execution): Record<string, Array<Record<string, unknown>>> {
	return Object.fromEntries(
		Object.entries(execution.data.resultData.runData).map(([node, runs]) => [
			node,
			runs[0]?.data?.main?.[0]?.map((item) => item.json) ?? [],
		]),
	);
}

export interface RunResult {
	status: number;
	body: string;
	execution: Execution;
	out: Record<string, Array<Record<string, unknown>>>;
}

export interface OAuth2Suite {
	readonly n8n: Session;
	readonly apiKey: string;
	readonly oauth: Credential;
	readonly basic: Credential;
	readonly client: OAuthClient;
	readonly clientName: string;
	readonly accessToken: string;
	readonly secrets: string[];
	leakedSecrets(...texts: string[]): number[];
	refreshSecrets(): void;
}

/** Uses the shared n8n owner session, creates OAuth2 + Basic credentials and completes the OAuth2 consent flow. */
export async function setupOAuth2Suite(
	n8nUrl: string,
	nextcloudUrl: string,
	label: string,
	runId: string,
): Promise<OAuth2Suite> {
	const n8n = new Session(n8nUrl, inject('e2e').n8nCookies);
	const apiKey = await createApiKey(n8n);
	const clientName = `e2e-${label}-${runId}`;
	const client = addOAuthClient(clientName, `${n8nUrl}/rest/oauth2-credential/callback`);
	const create = async (type: string, name: string, data: Record<string, unknown>) =>
		(await n8n.json<{ data: Credential }>('/rest/credentials', 'POST', { name, type, data })).data;

	const oauth = await create('nextcloudOAuth2Api', `Nextcloud OAuth2 ${label} ${runId}`, {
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
	const basic = await create('nextcloudApi', `Nextcloud Basic ${label} ${runId}`, {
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

	const secrets: string[] = [];
	let accessToken = '';
	const suite: OAuth2Suite = {
		n8n,
		apiKey,
		oauth,
		basic,
		client,
		clientName,
		get accessToken() {
			return accessToken;
		},
		get secrets() {
			return secrets;
		},
		leakedSecrets(...texts: string[]): number[] {
			if (secrets.length < 3) {
				throw new Error('no secrets known: the consent step did not complete');
			}
			return secrets.flatMap((secret, index) =>
				texts.some((text) => text.includes(secret)) ? [index] : [],
			);
		},
		refreshSecrets(): void {
			const stored = exportCredentialData(oauth.id) as {
				clientSecret: string;
				oauthTokenData?: { access_token?: string; refresh_token?: string };
			};
			accessToken = stored.oauthTokenData?.access_token ?? accessToken;
			for (const secret of [
				stored.clientSecret,
				stored.oauthTokenData?.access_token ?? '',
				stored.oauthTokenData?.refresh_token ?? '',
			]) {
				if (secret && !secrets.includes(secret)) secrets.push(secret);
			}
		},
	};
	suite.refreshSecrets();
	return suite;
}

export type WorkflowPublicationStatus = {
	status: 'in_progress' | 'published' | 'partial' | 'failed' | 'not_published';
	liveVersionId?: string | null;
	pendingVersionId?: string | null;
	triggers?: Array<{ nodeId?: string; status: string; errorMessage?: string | null }>;
};

/**
 * Activation via the REST API publishes through the async outbox, so wait until
 * the version's triggers are live before creating changes for them to see.
 */
export async function waitForWorkflowPublished(
	suite: OAuth2Suite,
	workflowId: string,
	versionId: string,
	timeoutMs = 60_000,
): Promise<void> {
	await waitFor(
		`workflow ${workflowId} publication`,
		async () => {
			const response = await suite.n8n.json<
				{ data?: WorkflowPublicationStatus } & WorkflowPublicationStatus
			>(`/rest/workflows/${workflowId}/publication-status`);
			const status = response.data ?? response;
			if (status.status === 'failed' || status.status === 'partial') {
				throw new Error(
					`workflow publication ${status.status}: ${JSON.stringify(status.triggers ?? [])}`,
				);
			}
			const liveMatches = status.liveVersionId === undefined || status.liveVersionId === versionId;
			return status.status === 'published' && liveMatches ? true : undefined;
		},
		timeoutMs,
		1_000,
	);
}

/**
 * Keeps making changes until the trigger runs, and returns that execution.
 * With n8n's default durable poll cursors the activation poll persists nothing
 * when it emits nothing, so the first scheduled tick is the one that seeds, and a
 * change made before it becomes part of the seed. The REST API does not say when
 * that tick has happened, so one change after publication is not enough.
 */
export async function changeUntilExecution(
	suite: OAuth2Suite,
	n8nUrl: string,
	workflowId: string,
	label: string,
	makeChange: (attempt: number) => Promise<void>,
	changeEveryMs = 20_000,
	timeoutMs = 240_000,
): Promise<Execution> {
	let attempt = 0;
	let nextChangeAt = 0;
	return await waitFor(
		label,
		async () => {
			if (Date.now() >= nextChangeAt) {
				nextChangeAt = Date.now() + changeEveryMs;
				await makeChange(++attempt);
			}
			try {
				const execution = await latestExecution(n8nUrl, suite.apiKey, workflowId);
				return ['success', 'error', 'failed', 'crashed'].includes(execution.status)
					? execution
					: undefined;
			} catch {
				return undefined;
			}
		},
		timeoutMs,
		2_000,
	);
}

export async function runWorkflow(
	suite: OAuth2Suite,
	n8nUrl: string,
	workflow: { name: string; nodes: unknown[]; connections: unknown },
	path: string,
): Promise<RunResult> {
	const { id } = await createAndPublish(suite.n8n, workflow);
	try {
		const { status, body } = await callWebhook(n8nUrl, path);
		const execution = await latestExecution(n8nUrl, suite.apiKey, id);
		return { status, body, execution, out: outputs(execution) };
	} finally {
		await deleteWorkflow(suite.n8n, id);
	}
}
