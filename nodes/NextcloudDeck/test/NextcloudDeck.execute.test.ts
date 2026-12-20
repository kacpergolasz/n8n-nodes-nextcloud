import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { NextcloudDeck } from '../NextcloudDeck.node';

// Each input item carries its own resource / operation. If execute() read either parameter at a
// fixed index (e.g. 0) instead of the loop index, the error for a later item would name an
// earlier item's value (#62).
const ITEM_PARAMS: Array<Record<string, string>> = [
	{ resource: 'board', operation: 'bogusA' },
	{ resource: 'board', operation: 'bogusB' },
	{ resource: 'bogus', operation: 'bogusC' },
];

function createExecuteContext(params: Array<Record<string, string>>): IExecuteFunctions {
	return {
		getInputData: (): INodeExecutionData[] => params.map((_, index) => ({ json: { index } })),
		getNodeParameter: (name: string, itemIndex: number, defaultValue?: unknown) => {
			if (name === 'authentication') {
				return defaultValue;
			}
			const itemParams = params[itemIndex];
			if (itemParams === undefined) {
				throw new Error(`Item index out of range: ${itemIndex}`);
			}
			if (!(name in itemParams)) {
				throw new Error(`Unexpected parameter "${name}" for item ${itemIndex}`);
			}
			return itemParams[name];
		},
		getCredentials: async () => ({
			baseUrl: 'https://cloud.example.com',
			username: 'alice',
			appPassword: 'secret-token',
		}),
		continueOnFail: () => true,
		getNode: () => ({
			name: 'NextcloudDeck',
			type: 'NextcloudDeck',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
	} as unknown as IExecuteFunctions;
}

describe('NextcloudDeck.execute per-item dispatch', () => {
	it('resolves resource and operation from each item, not from item 0', async () => {
		const [output] = await new NextcloudDeck().execute.call(createExecuteContext(ITEM_PARAMS));

		expect(output).toHaveLength(3);
		expect(output.map((item) => item.pairedItem)).toEqual([{ item: 0 }, { item: 1 }, { item: 2 }]);
		expect(output[0].json.error).toContain(
			'The resource "board" with operation "bogusA" is not supported.',
		);
		expect(output[1].json.error).toContain(
			'The resource "board" with operation "bogusB" is not supported.',
		);
		expect(output[2].json.error).toContain('Unsupported resource: bogus');
	});
});
