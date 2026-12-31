import { runListSearch, runPoll } from '../../shared/test/executeHarness';
import { getFeeds } from '../listSearch/getFeeds';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudNewsTrigger } from '../NextcloudNewsTrigger.node';

function locator(value: string) {
	return { mode: 'id', value };
}

describe('Nextcloud News Trigger authentication description', () => {
	const { description } = new NextcloudNewsTrigger();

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

describe('Nextcloud News Trigger credential routing', () => {
	const node = new NextcloudNewsTrigger();
	const baseParams = {
		folder: locator(''),
		feed: locator(''),
		unreadOnly: false,
		pageSize: 100,
		maxPagesPerPoll: 5,
	};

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
			replies: [{ items: [] }],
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
			replies: [{ folders: [{ id: 1, name: 'Tech' }] }],
		});

		expect(requests).toHaveLength(1);
		expect(requests[0].credentialName).toBe(credentialName);
		expect(result.results).toEqual([{ name: 'Tech', value: '1' }]);
	});

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
		[undefined, 'nextcloudApi'],
	])('lists feeds with %s using %s', async (authentication, credentialName) => {
		const { requests, result } = await runListSearch(getFeeds, {
			currentParams: authentication === undefined ? {} : { authentication },
			replies: [
				{
					feeds: [
						{
							id: 67,
							url: 'http://localhost/feed.xml',
							title: 'Tech Feed',
						},
					],
				},
			],
		});

		expect(requests).toHaveLength(1);
		expect(requests[0].credentialName).toBe(credentialName);
		expect(result.results).toEqual([{ name: 'Tech Feed', value: '67' }]);
	});
});
