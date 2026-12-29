import { Session, waitFor } from './http';
import { compose } from './nextcloud';

export const OWNER = { email: 'e2e@example.com', password: 'E2e-Password-1' };

/**
 * Owner setup. While booting, n8n answers *every* route with 200 "n8n is starting up. Please
 * wait" (plain text), so a 200 proves nothing: only a JSON body counts. Setup is idempotent,
 * so repeat it until a cookieless login returns JSON.
 *
 * Returns that logged-in session. All suites share it: n8n allows 5 logins a minute per email,
 * with no setting to change it, so a login per suite fails with 429 on a fast run.
 */
export async function ensureOwner(origin: string): Promise<Session> {
	const post = async (path: string, body: unknown, session = new Session(origin)) => {
		const res = await session.request(path, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		});
		return { ok: res.ok, text: await res.text() };
	};
	return waitFor(
		'n8n to finish starting and accept the owner',
		async () => {
			const setup = await post('/rest/owner/setup', {
				...OWNER,
				firstName: 'E2E',
				lastName: 'Owner',
			});
			if (!setup.text.startsWith('{')) return false;
			const session = new Session(origin);
			const login = await post(
				'/rest/login',
				{ emailOrLdapLoginId: OWNER.email, password: OWNER.password },
				session,
			);
			return login.ok && login.text.startsWith('{') && session;
		},
		120_000,
		3_000,
	);
}

interface Workflow {
	id: string;
	versionId: string;
}

export async function createAndPublish(
	session: Session,
	workflow: { name: string; nodes: unknown[]; connections: unknown },
): Promise<Workflow> {
	const created = await session.json<{ data: Workflow }>('/rest/workflows', 'POST', {
		...workflow,
		settings: {},
	});
	await session.json(`/rest/workflows/${created.data.id}/activate`, 'POST', {
		versionId: created.data.versionId,
	});
	return created.data;
}

export async function deleteWorkflow(session: Session, id: string): Promise<void> {
	await session.request(`/rest/workflows/${id}/archive`, { method: 'POST' });
}

/** Publishing registers webhooks asynchronously: retry while n8n answers 404. */
export async function callWebhook(
	origin: string,
	path: string,
): Promise<{ status: number; body: string }> {
	return waitFor(
		`webhook ${path} to register`,
		async () => {
			const res = await fetch(`${origin}/webhook/${path}`, { method: 'POST' });
			const body = await res.text();
			return res.status === 404 ? undefined : { status: res.status, body };
		},
		30_000,
		500,
	);
}

export async function createApiKey(session: Session): Promise<string> {
	const { data } = await session.json<{ data: { rawApiKey: string } }>('/rest/api-keys', 'POST', {
		label: `e2e-${Date.now()}`,
		scopes: ['execution:read', 'execution:list', 'workflow:read', 'workflow:list'],
		expiresAt: null,
	});
	return data.rawApiKey;
}

interface ExecutionNodeRun {
	error?: { message?: string; description?: string };
	data?: { main?: Array<Array<{ json: Record<string, unknown> }>> };
}

export interface Execution {
	id: string;
	status: string;
	data: {
		resultData: {
			error?: { message?: string };
			runData: Record<string, ExecutionNodeRun[]>;
		};
	};
}

/** Latest execution of a workflow with full run data, via the public API. */
export async function latestExecution(
	origin: string,
	apiKey: string,
	workflowId: string,
): Promise<Execution> {
	const headers = { 'X-N8N-API-KEY': apiKey };
	const list = await fetch(`${origin}/api/v1/executions?workflowId=${workflowId}&limit=1`, {
		headers,
	});
	const { data } = (await list.json()) as { data: Array<{ id: string }> };
	if (!data[0]) throw new Error(`no execution recorded for workflow ${workflowId}`);
	const detail = await fetch(`${origin}/api/v1/executions/${data[0].id}?includeData=true`, {
		headers,
	});
	return (await detail.json()) as Execution;
}

/** One-line summary of what failed, for assertion messages. */
export function describeFailure(execution: Execution): string {
	const { runData, error } = execution.data.resultData;
	const failed = Object.entries(runData).find(([, runs]) => runs.some((run) => run.error));
	const detail = failed?.[1].find((run) => run.error)?.error;
	return `${execution.status}: ${failed?.[0] ?? '(workflow)'}: ${detail?.message ?? error?.message}${
		detail?.description ? ` — ${detail.description}` : ''
	}`;
}

/** Decrypted credential data. The REST API redacts secrets, the CLI inside the container does not. */
export function exportCredentialData(id: string): Record<string, unknown> {
	const out = compose(
		'exec',
		'-T',
		'n8n',
		'n8n',
		'export:credentials',
		`--id=${id}`,
		'--decrypted',
	);
	const [credential] = JSON.parse(out.slice(out.indexOf('['))) as Array<{
		data: Record<string, unknown>;
	}>;
	return credential.data;
}
