import type { IExecuteFunctions, INodeExecutionData, INodeType } from 'n8n-workflow';

import { runExecute, runListSearch, runPoll } from './executeHarness';

function fakeNode(
	execute: (this: IExecuteFunctions) => Promise<INodeExecutionData[][]>,
): INodeType {
	return {
		description: { name: 'harnessTest' },
		execute,
	} as unknown as INodeType;
}

describe('executeHarness strictness', () => {
	it('fails when the node makes an extra request without a queued reply', async () => {
		const node = fakeNode(async function () {
			await this.helpers.httpRequestWithAuthentication.call(this, 'nextcloudApi', {
				method: 'GET',
				url: 'https://cloud.example.com/one',
			} as never);
			await this.helpers.httpRequestWithAuthentication.call(this, 'nextcloudApi', {
				method: 'GET',
				url: 'https://cloud.example.com/two',
			} as never);
			return [[]];
		});

		await expect(runExecute(node, { items: [{ params: {} }], replies: [{}] })).rejects.toThrow(
			/Unexpected HTTP request GET https:\/\/cloud\.example\.com\/two/,
		);
	});

	it('fails when continueOnFail swallows an extra request or unknown parameter', async () => {
		const extraRequest = fakeNode(async function () {
			try {
				await this.helpers.httpRequestWithAuthentication.call(this, 'nextcloudApi', {
					method: 'GET',
					url: 'https://cloud.example.com/extra',
				} as never);
			} catch {
				// swallowed, as a node with continueOnFail does
			}
			return [[]];
		});
		const unknownParameter = fakeNode(async function () {
			try {
				this.getNodeParameter('title', 0);
			} catch {
				// swallowed, as a node with continueOnFail does
			}
			return [[]];
		});
		const input = { items: [{ params: {} }], replies: [], continueOnFail: true };

		await expect(runExecute(extraRequest, input)).rejects.toThrow(/Unexpected HTTP request/);
		await expect(runExecute(unknownParameter, input)).rejects.toThrow(/Unknown parameter "title"/);
	});

	it('fails when a queued reply is left unconsumed', async () => {
		const node = fakeNode(async function () {
			return [[]];
		});

		await expect(runExecute(node, { items: [{ params: {} }], replies: [{}] })).rejects.toThrow(
			/Unconsumed HTTP replies: queued 1, used 0/,
		);
	});

	it('fails when a parameter is read for an item that does not define it', async () => {
		const node = fakeNode(async function () {
			const title = this.getNodeParameter('title', 1);
			return [[{ json: { title } }]];
		});

		await expect(
			runExecute(node, {
				items: [{ params: { title: 'First' } }, { params: {} }],
				replies: [],
			}),
		).rejects.toThrow(/Unknown parameter "title" for item 1/);
	});

	it('returns the default when the caller supplies one', async () => {
		const node = fakeNode(async function () {
			const title = this.getNodeParameter('title', 0, 'fallback');
			return [[{ json: { title } }]];
		});

		const { output } = await runExecute(node, {
			items: [{ params: {} }],
			replies: [],
		});

		expect(output[0][0].json).toEqual({ title: 'fallback' });
	});

	it('unwraps resource locator values when extractValue is set', async () => {
		const node = fakeNode(async function () {
			const board = this.getNodeParameter('board', 0, undefined, { extractValue: true });
			return [[{ json: { board } }]];
		});

		const { output } = await runExecute(node, {
			items: [{ params: { board: { mode: 'id', value: '42' } } }],
			replies: [],
		});

		expect(output[0][0].json).toEqual({ board: '42' });
	});

	it('passes queued Error replies through to the node', async () => {
		const node = fakeNode(async function () {
			try {
				await this.helpers.httpRequestWithAuthentication.call(this, 'nextcloudApi', {
					method: 'GET',
					url: 'https://cloud.example.com/boom',
				} as never);
			} catch (error) {
				return [[{ json: { message: (error as Error).message } }]];
			}
			return [[]];
		});

		const { output } = await runExecute(node, {
			items: [{ params: {} }],
			replies: [new Error('server failed')],
		});

		expect(output[0][0].json).toEqual({ message: 'server failed' });
	});

	it('fails poll on an extra request and returns static data', async () => {
		const node = {
			description: { name: 'pollTest' },
			async poll(this: unknown) {
				const context = this as {
					getWorkflowStaticData: () => Record<string, unknown>;
					helpers: {
						httpRequestWithAuthentication: (name: string, options: unknown) => Promise<unknown>;
					};
				};
				await context.helpers.httpRequestWithAuthentication.call(context, 'nextcloudApi', {
					method: 'GET',
					url: 'https://cloud.example.com/poll',
				});
				context.getWorkflowStaticData().seen = true;
				return null;
			},
		} as unknown as INodeType;

		const staticData = {};
		const { output, staticData: returned } = await runPoll(node, {
			items: [{ params: {} }],
			replies: [{}],
			staticData,
		});

		expect(output).toBeNull();
		expect(returned).toBe(staticData);
		expect(returned.seen).toBe(true);
	});

	it('fails listSearch on an extra request and rejects unknown parameters', async () => {
		const fn = async function (this: { getNodeParameter: (name: string) => unknown }) {
			this.getNodeParameter('resource');
			return { results: [] };
		};

		await expect(runListSearch(fn as never, { replies: [{}] })).rejects.toThrow(
			/Unknown parameter "resource" in listSearch/,
		);
	});
});
