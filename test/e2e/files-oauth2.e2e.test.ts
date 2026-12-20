import { inject } from 'vitest';

import { waitFor } from './http';
import { describeFailure } from './n8n';
import { deleteOAuthClient, revokeTokens } from './nextcloud';
import {
	ADMIN,
	appNode,
	chain,
	locator,
	type OAuth2Suite,
	type RunResult,
	runWorkflow,
	setupOAuth2Suite,
} from './oauth2';

/**
 * Live verification of Nextcloud Files with the shared OAuth2 credential
 * (Phase 4 of context/changes/oauth2-for-files-deck-and-news): create folder,
 * list, getFolders picker, Basic Auth regression and the revoked-token failure.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');
const runId = Date.now().toString(36);

describe('Nextcloud Files with the shared OAuth2 credential (live n8n + Nextcloud)', () => {
	let suite: OAuth2Suite;

	beforeAll(async () => {
		suite = await setupOAuth2Suite(n8nUrl, nextcloudUrl, 'files', runId);
	});

	describe('Files under OAuth2', () => {
		const folderPath = `/e2e-files-oauth2-${runId}`;
		let result: RunResult;
		let picker: Array<{ name: string; value: string }>;

		beforeAll(async () => {
			const { workflow, path } = chain('files-oauth2', [
				appNode(
					'Create',
					'CUSTOM.nextcloudFiles',
					'oAuth2',
					suite.oauth,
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
					suite.oauth,
					{
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: true,
					},
					440,
				),
			]);
			result = await runWorkflow(suite, n8nUrl, workflow, path);

			const response = await suite.n8n.json<{ data: { results: typeof picker } }>(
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
					credentials: { nextcloudOAuth2Api: suite.oauth },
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
			expect(suite.leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});

	describe('Files under Basic Auth', () => {
		const folderPath = `/e2e-files-basic-${runId}`;
		let result: RunResult;

		beforeAll(async () => {
			const { workflow, path } = chain('files-basic', [
				appNode(
					'Create',
					'CUSTOM.nextcloudFiles',
					'basicAuth',
					suite.basic,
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
					suite.basic,
					{
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: true,
					},
					440,
				),
			]);
			result = await runWorkflow(suite, n8nUrl, workflow, path);
		});

		it('should finish the workflow when create and list use Basic Auth', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should include the new folder when List reads the root under Basic Auth', () => {
			expect(result.out.List.map((entry) => entry.path)).toContain(folderPath);
		});
	});

	describe('an authentication failure with OAuth2: token and client are revoked in Nextcloud', () => {
		let revoked: number;
		let result: RunResult;

		beforeAll(async () => {
			// Last group on purpose: this kills the access token the others rely on.
			// The token alone is not enough: n8n would refresh it silently and succeed.
			// Re-read the stored token in case n8n refreshed it during earlier runs.
			suite.refreshSecrets();
			const accessToken = suite.accessToken;
			revoked = revokeTokens(ADMIN.user, suite.clientName);
			deleteOAuthClient(suite.client.id);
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
					suite.oauth,
					{
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: true,
					},
					220,
				),
			]);
			result = await runWorkflow(suite, n8nUrl, workflow, path);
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
			expect(suite.leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
		});
	});
});
