/* eslint-disable @n8n/community-nodes/require-node-api-error, @n8n/community-nodes/no-restricted-globals -- dev-only e2e harness, never published (package files: dist) */
/** Minimal fetch wrapper with a cookie jar and manual redirect handling. */
export class Session {
	private readonly cookies: Map<string, string>;

	/** `cookies` continues a session that is already logged in (see `exportCookies`). */
	constructor(
		private readonly origin: string,
		cookies: Record<string, string> = {},
	) {
		this.cookies = new Map(Object.entries(cookies));
	}

	exportCookies(): Record<string, string> {
		return Object.fromEntries(this.cookies);
	}

	private storeCookies(res: Response): void {
		for (const line of res.headers.getSetCookie()) {
			const [pair] = line.split(';');
			const eq = pair.indexOf('=');
			this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1));
		}
	}

	async request(path: string, init: RequestInit = {}): Promise<Response> {
		const url = path.startsWith('http') ? path : `${this.origin}${path}`;
		const headers = new Headers(init.headers);
		if (this.cookies.size) {
			headers.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
		}
		const send = () => fetch(url, { ...init, headers, redirect: 'manual' });
		// n8n closes idle keep-alive sockets after 5s; fetch may reuse a dead one. Retry once.
		const res = await send().catch(() => send());
		this.storeCookies(res);
		return res;
	}

	async json<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
		const res = await this.request(path, {
			method,
			headers: body === undefined ? {} : { 'content-type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		const text = await res.text();
		if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 500)}`);
		try {
			return JSON.parse(text) as T;
		} catch {
			throw new Error(`${method} ${path} -> ${res.status}: not JSON: ${text.slice(0, 200)}`);
		}
	}
}

export async function waitFor<T>(
	label: string,
	fn: () => Promise<T | undefined | false>,
	timeoutMs = 60_000,
	intervalMs = 1_000,
): Promise<T> {
	const deadline = Date.now() + timeoutMs;
	let lastError: unknown;
	while (Date.now() < deadline) {
		try {
			const value = await fn();
			if (value) return value;
		} catch (error) {
			lastError = error;
		}
		await new Promise((resolve) => setTimeout(resolve, intervalMs));
	}
	throw new Error(`Timed out waiting for ${label}${lastError ? `: ${String(lastError)}` : ''}`);
}

export interface RawHttpResponse {
	method: string;
	path: string;
	status: number;
	body: Buffer;
	text: string;
	headers: Headers;
}

/**
 * One authenticated HTTP call that keeps the reply as raw bytes and as text.
 * Used by the reply recorder; unlike `Session.json`, non-2xx replies are returned.
 */
export async function authenticatedRawRequest(
	origin: string,
	authHeader: string,
	method: string,
	path: string,
	body?: unknown,
): Promise<RawHttpResponse> {
	const headers: Record<string, string> = {
		Authorization: authHeader,
		'OCS-APIRequest': 'true',
		'Content-Type': 'application/json',
	};
	const response = await fetch(`${origin}${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const raw = Buffer.from(await response.arrayBuffer());
	return {
		method,
		path,
		status: response.status,
		body: raw,
		text: raw.toString('utf8'),
		headers: response.headers,
	};
}
