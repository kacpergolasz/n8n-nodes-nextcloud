import { inject } from 'vitest';

import { describeFailure, type Execution } from './n8n';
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
 * Live proof that a failed item with `onError: continueErrorOutput` leaves the
 * action nodes through the error output (output index 1), not the success output.
 */
const { n8nUrl, nextcloudUrl } = inject('e2e');
const runId = Date.now().toString(36);

interface ErrorOutputCase {
	label: string;
	nodeName: string;
	nodeType: string;
	parameters: Record<string, unknown>;
}

const cases: ErrorOutputCase[] = [
	{
		label: 'Calendar',
		nodeName: 'Calendar event get',
		nodeType: 'CUSTOM.nextcloudCalendar',
		parameters: {
			resource: 'event',
			operation: 'get',
			calendar: locator('personal'),
			eventId: `e2e-missing-${runId}`,
		},
	},
	{
		label: 'Deck',
		nodeName: 'Deck board get',
		nodeType: 'CUSTOM.nextcloudDeck',
		parameters: {
			resource: 'board',
			operation: 'get',
			board: locator('999999999'),
		},
	},
	{
		label: 'Files',
		nodeName: 'Files file delete',
		nodeType: 'CUSTOM.nextcloudFiles',
		parameters: {
			resource: 'file',
			operation: 'delete',
			path: locator(`/e2e-missing-${runId}.txt`),
		},
	},
	{
		label: 'News',
		nodeName: 'News folder delete',
		nodeType: 'CUSTOM.nextcloudNews',
		parameters: {
			resource: 'folder',
			operation: 'delete',
			folder: locator('999999999'),
		},
	},
];

function outputItems(
	execution: Execution,
	nodeName: string,
	outputIndex: number,
): Array<Record<string, unknown>> {
	const runs = execution.data.resultData.runData[nodeName];
	return (runs?.[0]?.data?.main?.[outputIndex] ?? []).map((item) => item.json);
}

describe('HTTP errors leave through the error output in live n8n', () => {
	let suite: OAuth2Suite;

	beforeAll(async () => {
		suite = await setupOAuth2Suite(n8nUrl, nextcloudUrl, 'error-output', runId);
	});

	it.each(cases)(
		'$label: a missing resource leaves the success output empty and lands on the error output',
		async ({ label, nodeName, nodeType, parameters }) => {
			const { workflow, path } = chain(`error-output-${label.toLowerCase()}`, [
				{
					...appNode(nodeName, nodeType, 'basicAuth', suite.basic, parameters, 220),
					onError: 'continueErrorOutput',
				},
			]);

			const result: RunResult = await runWorkflow(suite, n8nUrl, workflow, path);

			expect(
				result.execution.data.resultData.error,
				describeFailure(result.execution),
			).toBeUndefined();
			expect(result.out[nodeName] ?? []).toEqual([]);

			const errorItems = outputItems(result.execution, nodeName, 1);
			expect(errorItems).toHaveLength(1);
			expect(typeof errorItems[0].error).toBe('string');
			expect(errorItems[0].error).not.toBe('');
			const details = errorItems[0].details as { statusCode?: unknown } | undefined;
			expect(typeof details?.statusCode).toBe('number');
			expect(details?.statusCode as number).toBeGreaterThanOrEqual(400);
			expect(details?.statusCode as number).toBeLessThan(600);
		},
	);
});
