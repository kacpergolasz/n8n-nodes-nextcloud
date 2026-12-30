/* eslint-disable @n8n/community-nodes/require-node-api-error -- test-only fake nodes */
import type {
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeType,
	IPollFunctions,
} from 'n8n-workflow';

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

	function fakePollNode(
		poll: (this: IPollFunctions) => Promise<INodeExecutionData[][] | null>,
	): INodeType {
		return { description: { name: 'pollTest' }, poll } as unknown as INodeType;
	}

	async function request(context: IPollFunctions | ILoadOptionsFunctions, path: string) {
		await context.helpers.httpRequestWithAuthentication.call(context, 'nextcloudApi', {
			method: 'GET',
			url: `https://cloud.example.com/${path}`,
		});
	}

	it('returns the static data a poll wrote', async () => {
		const node = fakePollNode(async function () {
			await request(this, 'poll');
			this.getWorkflowStaticData('node').seen = true;
			return null;
		});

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

	it('fails poll on an extra request, an unconsumed reply or an unknown parameter', async () => {
		const extra = fakePollNode(async function () {
			await request(this, 'extra').catch(() => {});
			return null;
		});
		const idle = fakePollNode(async () => null);
		const unknown = fakePollNode(async function () {
			this.getNodeParameter('path');
			return null;
		});
		const items = [{ params: {} }];

		await expect(runPoll(extra, { items, replies: [] })).rejects.toThrow(/Unexpected HTTP request/);
		await expect(runPoll(idle, { items, replies: [{}] })).rejects.toThrow(/Unconsumed HTTP/);
		await expect(runPoll(unknown, { items, replies: [] })).rejects.toThrow(
			/Unknown parameter "path" for poll/,
		);
	});

	it('fails listSearch on an extra request, an unconsumed reply or an unknown parameter', async () => {
		const extra = async function (this: ILoadOptionsFunctions) {
			await request(this, 'extra').catch(() => {});
			return { results: [] };
		};
		const idle = async function (this: ILoadOptionsFunctions) {
			return { results: [] };
		};
		const unknown = async function (this: ILoadOptionsFunctions) {
			this.getNodeParameter('resource');
			return { results: [] };
		};

		await expect(runListSearch(extra, { replies: [] })).rejects.toThrow(/Unexpected HTTP request/);
		await expect(runListSearch(idle, { replies: [{}] })).rejects.toThrow(/Unconsumed HTTP/);
		await expect(runListSearch(unknown, { replies: [] })).rejects.toThrow(
			/Unknown parameter "resource" in listSearch/,
		);
	});

	it('reports a violation the node replaced with its own error', async () => {
		const node = fakeNode(async function () {
			try {
				this.getNodeParameter('title', 0);
			} catch {
				throw new Error('scrubbed');
			}
			return [[]];
		});

		await expect(runExecute(node, { items: [{ params: {} }], replies: [] })).rejects.toThrow(
			/Unknown parameter "title"/,
		);
	});

	it('hands the node the authentication a test sets', async () => {
		const node = fakeNode(async function () {
			const authentication = this.getNodeParameter('authentication', 0, 'basicAuth');
			return [[{ json: { authentication } }]];
		});

		const { output } = await runExecute(node, {
			items: [{ params: { authentication: 'oAuth2' } }],
			replies: [],
		});

		expect(output[0][0].json).toEqual({ authentication: 'oAuth2' });
	});

	it('wraps items in returnJsonArray as n8n does', async () => {
		const node = fakePollNode(async function () {
			return [this.helpers.returnJsonArray([{ a: 1 }, { json: { b: 2 } }])];
		});

		const { output } = await runPoll(node, { items: [{ params: {} }], replies: [] });

		expect(output).toStrictEqual([[{ json: { a: 1 } }, { json: { b: 2 } }]]);
	});

	it('rejects test parameters the node description does not declare', async () => {
		const node = {
			description: {
				name: 'described',
				properties: [
					{
						name: 'operation',
						type: 'options',
						options: [{ name: 'Get', value: 'get' }],
					},
					{ name: 'title', type: 'string', displayOptions: { show: { operation: ['get'] } } },
					{ name: 'other', type: 'string', displayOptions: { show: { operation: ['create'] } } },
					{ name: 'extra', type: 'collection', options: [{ name: 'archived' }] },
				],
			},
			execute: async () => [[]],
		} as unknown as INodeType;
		const run = (params: Record<string, unknown>) =>
			runExecute(node, { items: [{ params: { operation: 'get', ...params } }], replies: [] });

		await expect(run({ title: 'a', extra: { archived: false } })).resolves.toBeDefined();
		await expect(run({ colour: 'a' })).rejects.toThrow(/"colour" is not declared/);
		await expect(run({ other: 'a' })).rejects.toThrow(/"other" is not declared/);
		await expect(run({ operation: 'getMany' })).rejects.toThrow(/no option "getMany"/);
		await expect(run({ extra: { pinned: true } })).rejects.toThrow(/no field "pinned"/);
	});
});
