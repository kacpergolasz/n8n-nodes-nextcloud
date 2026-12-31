/* eslint-disable @n8n/community-nodes/no-restricted-imports, @n8n/community-nodes/no-dangerous-functions -- dev-only e2e harness, never published (package files: dist) */
import { execFileSync } from 'node:child_process';

import { Session } from './http';

export const COMPOSE_FILE = new URL('./compose.yml', import.meta.url).pathname;

export function compose(...args: string[]): string {
	return execFileSync('docker', ['compose', '-f', COMPOSE_FILE, ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit'],
	});
}

export function basicAuthHeader(user: string, password: string): string {
	return `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
}

export type RawReply = {
	method: string;
	path: string;
	status: number;
	body: unknown;
};

/** JSON call against Nextcloud as an admin, returning the parsed body even on non-2xx. */
export async function rawNextcloudRequest(
	origin: string,
	authHeader: string,
	method: string,
	path: string,
	body?: unknown,
): Promise<RawReply> {
	const response = await fetch(`${origin}${path}`, {
		method,
		headers: {
			Authorization: authHeader,
			'OCS-APIRequest': 'true',
			Accept: 'application/json',
			...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await response.text();
	let parsed: unknown = text;
	try {
		parsed = text === '' ? '' : JSON.parse(text);
	} catch {
		// keep the text: WebDAV replies are not JSON
	}
	return { method, path, status: response.status, body: parsed };
}

export function rssFeed(title: string, tag: string): string {
	const items = [1, 2, 3]
		.map(
			(n) =>
				`<item><title>Item ${n}</title><link>http://localhost/e2e/${tag}/${n}</link>` +
				`<guid>e2e-${tag}-${n}</guid><description>Item ${n}</description>` +
				`<pubDate>Sun, 20 Dec 2026 1${n}:00:00 GMT</pubDate></item>`,
		)
		.join('');
	return (
		`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${title}</title>` +
		`<link>http://localhost/</link><description>e2e</description>${items}</channel></rss>`
	);
}

/** Serves an RSS file from the Nextcloud web root so the News app can fetch it locally. */
export function publishFeedFile(name: string, title: string, tag: string): string {
	occ('config:system:set', 'allow_local_remote_servers', '--value=true', '--type=boolean');
	const xml = rssFeed(title, tag).replace(/'/g, "'\\''");
	compose('exec', '-T', 'nextcloud', 'sh', '-c', `printf '%s' '${xml}' > /var/www/html/${name}`);
	return `http://localhost/${name}`;
}

export function occ(...args: string[]): string {
	return compose('exec', '-T', '-u', 'www-data', 'nextcloud', 'php', 'occ', ...args);
}

/** Installs (or enables) an app in the e2e Nextcloud; idempotent across kept stacks. */
export function ensureApp(app: string): void {
	const apps = JSON.parse(occ('app:list', '--output=json')) as {
		enabled: Record<string, unknown>;
		disabled: Record<string, unknown>;
	};
	if (app in apps.enabled) return;
	if (app in apps.disabled) {
		occ('app:enable', app);
		return;
	}
	occ('app:install', app);
}

export interface OAuthClient {
	id: number;
	clientId: string;
	clientSecret: string;
}

/** Registers an OAuth2 client via occ; no UI involved. */
export function addOAuthClient(name: string, redirectUri: string): OAuthClient {
	return JSON.parse(occ('oauth2:add-client', name, redirectUri, '--output=json')) as OAuthClient;
}

/**
 * Revokes the app passwords an OAuth client's consent created (they carry the client's name),
 * so the next request with that access token gets a 401. Returns how many were removed.
 */
export function revokeTokens(user: string, clientName: string): number {
	const tokens = JSON.parse(occ('user:auth-tokens:list', user, '--output=json')) as Array<{
		id: number;
		name: string;
	}>;
	const mine = tokens.filter((token) => token.name === clientName);
	for (const token of mine) occ('user:auth-tokens:delete', user, String(token.id));
	return mine.length;
}

/** Removes the client: n8n's silent token refresh then fails as well. */
export function deleteOAuthClient(id: number): void {
	occ('oauth2:delete-client', String(id));
}

function requestToken(html: string): string {
	const match = /data-requesttoken="([^"]+)"/.exec(html);
	if (!match) throw new Error('Nextcloud page carries no requesttoken');
	return match[1];
}

/** Nextcloud ships page state as base64 JSON in hidden inputs. */
function initialState<T>(html: string, key: string): T {
	const match = new RegExp(`id="initial-state-core-${key}"[^>]*value="([^"]+)"`).exec(html);
	if (!match) throw new Error(`no initial state "${key}" on the page`);
	return JSON.parse(Buffer.from(match[1], 'base64').toString('utf8')) as T;
}

const path = (url: string) => url.replace(/^https?:\/\/[^/]+/, '');

/**
 * Obtains an OAuth2 access token for an app directly from Nextcloud, without n8n:
 * registers the consent via grantConsent, then exchanges the code at the token endpoint.
 */
export async function getBearerToken(
	client: OAuthClient,
	redirectUri: string,
	publicOrigin: string,
	user: string,
	password: string,
): Promise<string> {
	const params = new URLSearchParams({
		response_type: 'code',
		client_id: client.clientId,
		redirect_uri: redirectUri,
		state: 'e2e',
	});
	const redirect = await grantConsent(
		`${publicOrigin}/apps/oauth2/authorize?${params.toString()}`,
		publicOrigin,
		user,
		password,
	);
	const code = new URL(redirect).searchParams.get('code');
	if (!code) throw new Error(`consent gave no code: ${redirect}`);

	const token = await fetch(`${publicOrigin}/apps/oauth2/api/v1/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			redirect_uri: redirectUri,
			client_id: client.clientId,
			client_secret: client.clientSecret,
		}),
	});
	const text = await token.text();
	if (!token.ok) throw new Error(`token exchange failed (${token.status}): ${text.slice(0, 300)}`);
	const parsed = JSON.parse(text) as { access_token?: string };
	if (!parsed.access_token)
		throw new Error(`token exchange gave no access token: ${text.slice(0, 300)}`);
	return parsed.access_token;
}

/**
 * Plays the browser for the OAuth2 consent screen: log in as the user, open the
 * authorization URL, press "Grant access", and return the redirect back to n8n
 * (the one carrying `code` and `state`).
 * `authorizeUrl` may point at the in-network host; `publicOrigin` is where the
 * test runner can actually reach Nextcloud.
 */
export async function grantConsent(
	authorizeUrl: string,
	publicOrigin: string,
	user: string,
	password: string,
): Promise<string> {
	const nc = new Session(publicOrigin);
	// Nextcloud rejects form posts that lack same-origin headers; a browser always sends them.
	const sameOrigin = { origin: publicOrigin, referer: `${publicOrigin}/login` };
	const form = { 'content-type': 'application/x-www-form-urlencoded', ...sameOrigin };

	const loginPage = await (await nc.request('/login')).text();
	const login = await nc.request('/login', {
		method: 'POST',
		headers: form,
		body: new URLSearchParams({
			user,
			password,
			timezone: 'UTC',
			timezone_offset: '0',
			requesttoken: requestToken(loginPage),
		}),
	});
	if (!login.headers.get('location')?.includes('/apps/')) {
		throw new Error(`Nextcloud login failed: ${login.status} -> ${login.headers.get('location')}`);
	}

	// authorize -> 303 -> /login/flow (the consent page)
	const url = new URL(authorizeUrl);
	const authorize = await nc.request(`${url.pathname}${url.search}`);
	const flowUrl = authorize.headers.get('location');
	if (!flowUrl) throw new Error(`authorize gave no redirect (${authorize.status})`);
	const flowPage = await (await nc.request(path(flowUrl))).text();
	const flow = initialState<{
		stateToken: string;
		clientIdentifier: string;
		providedRedirectUri: string;
	}>(flowPage, 'loginFlowAuth');

	// "Grant access"
	const granted = await nc.request('/login/flow', {
		method: 'POST',
		headers: form,
		body: new URLSearchParams({
			stateToken: flow.stateToken,
			clientIdentifier: flow.clientIdentifier,
			providedRedirectUri: flow.providedRedirectUri,
			requesttoken: requestToken(flowPage),
		}),
	});
	const location = granted.headers.get('location');
	if (!location?.includes('code=')) {
		throw new Error(`grant gave no code redirect (${granted.status}): ${location}`);
	}
	return location;
}
