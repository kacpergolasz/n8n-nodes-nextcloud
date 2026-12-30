import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { NextcloudDeck } from '../NextcloudDeck.node';

const REORDER_REPLY = [
	{
		id: 99,
		title: 'tz4',
		description: '',
		stackId: 37,
		type: 'plain',
		owner: { primaryKey: 'alice', uid: 'alice', displayname: 'Alice' },
		order: 0,
		archived: false,
		duedate: null,
		labels: null,
		assignedUsers: null,
		attachments: null,
		attachmentCount: null,
		commentsUnread: 0,
		overdue: 0,
		createdAt: 1686024933,
		lastModified: 1686024933,
		deletedAt: 0,
	},
	{
		id: 100,
		title: 'next',
		description: '',
		stackId: 37,
		type: 'plain',
		owner: { primaryKey: 'alice', uid: 'alice', displayname: 'Alice' },
		order: 1,
		archived: false,
		duedate: null,
		labels: null,
		assignedUsers: null,
		attachments: null,
		attachmentCount: null,
		commentsUnread: 0,
		overdue: 0,
		createdAt: 1686024933,
		lastModified: 1686024933,
		deletedAt: 0,
	},
];

function createMoveContext(): {
	context: IExecuteFunctions;
	httpRequestWithAuthentication: ReturnType<typeof vi.fn>;
} {
	const httpRequestWithAuthentication = vi.fn(async () => REORDER_REPLY);
	const params: Record<string, unknown> = {
		authentication: 'basicAuth',
		resource: 'card',
		operation: 'move',
		board: '1',
		cardId: '99',
		toStack: '37',
		order: 0,
	};
	const context = {
		getInputData: (): INodeExecutionData[] => [{ json: {} }],
		getNodeParameter: (name: string, _itemIndex: number, defaultValue?: unknown) => {
			if (name in params) {
				return params[name];
			}
			return defaultValue;
		},
		getCredentials: vi.fn(async () => ({
			baseUrl: 'https://cloud.example.com',
			username: 'alice',
			appPassword: 'secret-token',
		})),
		helpers: { httpRequestWithAuthentication },
		continueOnFail: () => false,
		getNode: () => ({
			name: 'NextcloudDeck',
			type: 'nextcloudDeck',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
	} as unknown as IExecuteFunctions;
	return { context, httpRequestWithAuthentication };
}

describe('NextcloudDeck Card -> Move', () => {
	it('returns moved: true when Deck replies with the reordered card list and sends one PUT', async () => {
		const { context, httpRequestWithAuthentication } = createMoveContext();

		const [output] = await new NextcloudDeck().execute.call(context);

		expect(output).toEqual([
			{
				json: { id: '99', stackId: '37', order: 0, moved: true },
				pairedItem: { item: 0 },
			},
		]);
		expect(httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			'nextcloudApi',
			expect.objectContaining({
				method: 'PUT',
				url: 'https://cloud.example.com/index.php/apps/deck/api/v1.0/boards/1/stacks/37/cards/99/reorder',
			}),
		);
	});

	it('fails instead of returning moved: true when the reply is not JSON', async () => {
		const { context, httpRequestWithAuthentication } = createMoveContext();
		httpRequestWithAuthentication.mockImplementation(async () => '<html>Login</html>');

		await expect(new NextcloudDeck().execute.call(context)).rejects.toThrow(
			'the action may have been applied',
		);
		expect(httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
	});
});
