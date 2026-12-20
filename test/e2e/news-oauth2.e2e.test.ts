import { inject } from 'vitest';

import { describeFailure } from './n8n';
import {
	appNode,
	chain,
	type OAuth2Suite,
	type RunResult,
	runWorkflow,
	setupOAuth2Suite,
} from './oauth2';

/**
 * Live verification of Nextcloud News with the shared OAuth2 credential
 * (Phase 4 of context/changes/oauth2-for-files-deck-and-news): create/list folder
 * under OAuth2 and the corresponding Basic Auth regression.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');
const runId = Date.now().toString(36);

describe('Nextcloud News with the shared OAuth2 credential (live n8n + Nextcloud)', () => {
	let suite: OAuth2Suite;

	beforeAll(async () => {
		suite = await setupOAuth2Suite(n8nUrl, nextcloudUrl, 'news', runId);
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
					suite.oauth,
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
					suite.oauth,
					{
						resource: 'folder',
						operation: 'getAll',
						returnAll: true,
					},
					440,
				),
			]);
			result = await runWorkflow(suite, n8nUrl, workflow, path);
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
			expect(suite.leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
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
					suite.basic,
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
					suite.basic,
					{
						resource: 'folder',
						operation: 'getAll',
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

		it('should include the new folder when Get Many lists folders under Basic Auth', () => {
			expect((result.out['Get Many'] ?? []).map((folder) => folder.name)).toContain(folderName);
		});
	});
});
