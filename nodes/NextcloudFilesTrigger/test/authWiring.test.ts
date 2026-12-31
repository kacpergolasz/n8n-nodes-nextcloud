import { clearPathListSearchCache } from '../../NextcloudFiles/GenericFunctions';
import { loadReply, runListSearch, runPoll } from '../../shared/test/executeHarness';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudFilesTrigger } from '../NextcloudFilesTrigger.node';

const FOLDER_LIST_XML = loadReply('files', 'folder.list') as string;
const EMPTY_LIST_XML = '<d:multistatus xmlns:d="DAV:"></d:multistatus>';

function locator(value: string) {
	return { mode: 'id', value };
}

describe('Nextcloud Files Trigger authentication description', () => {
	const { description } = new NextcloudFilesTrigger();

	it('exposes an authentication selector first, defaulting to Basic Auth', () => {
		const [first] = description.properties;
		expect(first.name).toBe('authentication');
		expect(first.type).toBe('options');
		expect(first.noDataExpression).toBe(true);
		expect(first.default).toBe('basicAuth');
		expect(first.options).toEqual([
			{ name: 'Basic Auth', value: 'basicAuth' },
			{ name: 'OAuth2', value: 'oAuth2' },
		]);
	});

	it('gates each credential on its authentication mode', () => {
		expect(description.credentials).toEqual([
			{
				name: 'nextcloudApi',
				required: true,
				displayOptions: { show: { authentication: ['basicAuth'] } },
			},
			{
				name: 'nextcloudOAuth2Api',
				required: true,
				displayOptions: { show: { authentication: ['oAuth2'] } },
			},
		]);
	});
});

describe('Nextcloud Files Trigger credential routing', () => {
	const node = new NextcloudFilesTrigger();
	const baseParams = {
		folderToWatch: locator('/'),
		event: ['fileCreated'],
	};

	beforeEach(() => {
		clearPathListSearchCache();
	});

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
		[undefined, 'nextcloudApi'],
	])('polls with %s using %s', async (authentication, credentialName) => {
		const { requests } = await runPoll(node, {
			items: [
				{
					params: {
						...(authentication === undefined ? {} : { authentication }),
						...baseParams,
					},
				},
			],
			replies: [FOLDER_LIST_XML],
		});

		expect(requests).toHaveLength(1);
		expect(requests[0].credentialName).toBe(credentialName);
	});

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
		[undefined, 'nextcloudApi'],
	])('lists folders with %s using %s', async (authentication, credentialName) => {
		const { requests, result } = await runListSearch(getFolders, {
			currentParams: authentication === undefined ? {} : { authentication },
			replies: [FOLDER_LIST_XML, EMPTY_LIST_XML],
		});

		expect(requests.length).toBeGreaterThan(0);
		expect(requests.every((request) => request.credentialName === credentialName)).toBe(true);
		expect(result.results).toEqual([{ name: '📁 Subfolder', value: '/Subfolder' }]);
	});
});
