/* eslint-disable @n8n/community-nodes/no-hardcoded-secrets -- dev-only e2e harness, never published (package files: dist) */
import { inject } from 'vitest';

import {
	addOAuthClient,
	deleteOAuthClient,
	getBearerToken,
	type OAuthClient,
	revokeTokens,
} from './nextcloud';

/**
 * Early probe for the Suite OAuth2 change (Phase 1, seeded for Phase 4): do the
 * Deck and News REST bases accept an OAuth2 Bearer token before those nodes are wired?
 */
const { nextcloudUrl } = inject('e2e');

const ADMIN = { user: 'admin', password: 'e2e-admin-password' };
const REDIRECT_URI = `${nextcloudUrl}/oauth-probe-callback`;
const CLIENT_NAME = `e2e-bearer-probe-${Date.now().toString(36)}`;

const ENDPOINTS = [
	['Deck', '/index.php/apps/deck/api/v1.0/boards'],
	['News', '/index.php/apps/news/api/v1-3/folders'],
] as const;

describe('Deck and News REST bases accept an OAuth2 Bearer token', () => {
	let client: OAuthClient;
	let accessToken: string;

	beforeAll(async () => {
		client = addOAuthClient(CLIENT_NAME, REDIRECT_URI);
		accessToken = await getBearerToken(
			client,
			REDIRECT_URI,
			nextcloudUrl,
			ADMIN.user,
			ADMIN.password,
		);
	});

	afterAll(() => {
		if (!client) return;
		revokeTokens(ADMIN.user, CLIENT_NAME);
		deleteOAuthClient(client.id);
	});

	it.each(ENDPOINTS)('%s answers 200 to a Bearer-authenticated GET', async (_app, path) => {
		const response = await fetch(`${nextcloudUrl}${path}`, {
			method: 'GET',
			headers: {
				authorization: `Bearer ${accessToken}`,
				accept: 'application/json',
				'OCS-APIRequest': 'true',
			},
		});
		const body = await response.text();

		expect(response.status, `${path} -> ${body.slice(0, 300)}`).toBe(200);
	});
});
