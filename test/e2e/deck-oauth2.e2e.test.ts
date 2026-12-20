import { inject } from 'vitest';

import { describeFailure } from './n8n';
import {
	appNode,
	chain,
	locator,
	type OAuth2Suite,
	type RunResult,
	runWorkflow,
	setupOAuth2Suite,
} from './oauth2';

/**
 * Live verification of Nextcloud Deck with the shared OAuth2 credential
 * (Phase 4 of context/changes/oauth2-for-files-deck-and-news): create/get board
 * under OAuth2 and the corresponding Basic Auth regression.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');
const runId = Date.now().toString(36);

describe('Nextcloud Deck with the shared OAuth2 credential (live n8n + Nextcloud)', () => {
	let suite: OAuth2Suite;

	beforeAll(async () => {
		suite = await setupOAuth2Suite(n8nUrl, nextcloudUrl, 'deck', runId);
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
					suite.oauth,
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
					suite.oauth,
					{
						resource: 'board',
						operation: 'get',
						board: locator('={{ $json.id }}'),
					},
					440,
				),
			]);
			result = await runWorkflow(suite, n8nUrl, workflow, path);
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
			expect(suite.leakedSecrets(result.body, JSON.stringify(result.execution))).toEqual([]);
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
					suite.basic,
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
					suite.basic,
					{
						resource: 'board',
						operation: 'get',
						board: locator('={{ $json.id }}'),
					},
					440,
				),
			]);
			result = await runWorkflow(suite, n8nUrl, workflow, path);
		});

		it('should finish the workflow when create and get use Basic Auth', () => {
			expect(result.status, describeFailure(result.execution)).toBe(200);
		});

		it('should return the stored board when Get reads it back under Basic Auth', () => {
			expect(result.out['Get board']?.[0]).toMatchObject({ title });
		});
	});
});
