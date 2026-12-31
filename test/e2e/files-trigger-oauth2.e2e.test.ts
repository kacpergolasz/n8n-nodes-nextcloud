import { inject } from 'vitest';

import { createAndPublish, deleteWorkflow, describeFailure, type Execution } from './n8n';
import { basicAuthHeader, rawNextcloudRequest } from './nextcloud';
import {
	ADMIN,
	locator,
	outputs,
	setupOAuth2Suite,
	triggerNode,
	waitForExecution,
	waitForWorkflowPublished,
	type OAuth2Suite,
} from './oauth2';

/**
 * Live verification of the Nextcloud Files Trigger under OAuth2: activated
 * polling fires on a new file, and getFolders works through dynamic-node-parameters.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');
const runId = Date.now().toString(36);
const FILES_ROOT = `/remote.php/dav/files/${ADMIN.user}`;

describe('Nextcloud Files Trigger under OAuth2 (live n8n + Nextcloud)', () => {
	let suite: OAuth2Suite;
	const folderPath = `/e2e-files-trigger-${runId}`;
	const fileName = `created-${runId}.txt`;
	let createFileStatus: number;
	let execution: Execution;
	let picker: Array<{ name: string; value: string }>;

	beforeAll(async () => {
		suite = await setupOAuth2Suite(n8nUrl, nextcloudUrl, 'files-trigger', runId);
		const authHeader = basicAuthHeader(ADMIN.user, ADMIN.password);
		const mkcol = await rawNextcloudRequest(
			nextcloudUrl,
			authHeader,
			'MKCOL',
			`${FILES_ROOT}${folderPath}`,
		);
		if (mkcol.status !== 201) {
			throw new Error(`MKCOL failed: ${mkcol.status} ${JSON.stringify(mkcol.body)}`);
		}

		const workflow = {
			name: `E2E/files-trigger-${runId}`,
			nodes: [
				triggerNode(
					'Files Trigger',
					'CUSTOM.nextcloudFilesTrigger',
					'oAuth2',
					suite.oauth,
					{
						folderToWatch: locator(folderPath),
						event: ['fileCreated', 'fileUpdated'],
					},
					220,
				),
			],
			connections: {},
		};
		const { id, versionId } = await createAndPublish(suite.n8n, workflow);
		try {
			await waitForWorkflowPublished(suite, id, versionId);
			const put = await rawNextcloudRequest(
				nextcloudUrl,
				authHeader,
				'PUT',
				`${FILES_ROOT}${encodeURI(folderPath)}/${fileName}`,
				{ from: 'e2e' },
			);
			createFileStatus = put.status;
			execution = await waitForExecution(suite, n8nUrl, id, 'files trigger execution');
		} finally {
			await deleteWorkflow(suite.n8n, id);
		}

		const response = await suite.n8n.json<{ data: { results: typeof picker } }>(
			'/rest/dynamic-node-parameters/resource-locator-results',
			'POST',
			{
				path: 'folderToWatch',
				methodName: 'getFolders',
				nodeTypeAndVersion: { name: 'CUSTOM.nextcloudFilesTrigger', version: 1 },
				currentNodeParameters: { authentication: 'oAuth2' },
				credentials: { nextcloudOAuth2Api: suite.oauth },
			},
		);
		picker = response.data.results;
	});

	it('should create the watched file', () => {
		expect(createFileStatus).toBeLessThan(300);
	});

	it('should fire the activated trigger when a file is created under OAuth2', () => {
		expect(execution.status, describeFailure(execution)).toBe('success');
		const items = outputs(execution)['Files Trigger'] ?? [];
		expect(items).toEqual([
			expect.objectContaining({
				event: 'fileCreated',
				path: `${folderPath}/${fileName}`,
			}),
		]);
	});

	it('should list the watched folder through getFolders under OAuth2', () => {
		expect(picker.map((option) => option.value)).toContain(folderPath);
	});

	it('should not expose tokens or the client secret in the execution data', () => {
		expect(suite.leakedSecrets(JSON.stringify(execution))).toEqual([]);
	});
});
