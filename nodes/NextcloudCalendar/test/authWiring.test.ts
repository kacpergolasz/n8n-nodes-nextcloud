import type { IExecuteFunctions } from 'n8n-workflow';

import { nextcloudRequest } from '../GenericFunctions';
import { NextcloudCalendar } from '../NextcloudCalendar.node';

describe('NextcloudCalendar authentication wiring', () => {
	const { description } = new NextcloudCalendar();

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

describe('nextcloudRequest credential selection', () => {
	function mockContext(authentication: string) {
		const httpRequestWithAuthentication = vi.fn(async () => 'ok');
		const context = {
			getNodeParameter: vi.fn((name: string, _index: number, defaultValue?: string) =>
				name === 'authentication' ? authentication : defaultValue,
			),
			helpers: { httpRequestWithAuthentication },
		} as unknown as IExecuteFunctions;
		return { context, httpRequestWithAuthentication };
	}

	it.each([
		['basicAuth', 'nextcloudApi'],
		['oAuth2', 'nextcloudOAuth2Api'],
	])('authenticates %s requests with %s', async (authentication, credentialName) => {
		const { context, httpRequestWithAuthentication } = mockContext(authentication);

		await nextcloudRequest(context, 'PROPFIND', 'https://cloud.example.com/remote.php/dav/');

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			credentialName,
			expect.objectContaining({ method: 'PROPFIND' }),
		);
	});

	it('prefers an explicitly passed credential name', async () => {
		const { context, httpRequestWithAuthentication } = mockContext('basicAuth');

		await nextcloudRequest(
			context,
			'GET',
			'https://cloud.example.com/x',
			undefined,
			undefined,
			'nextcloudOAuth2Api',
		);

		expect(httpRequestWithAuthentication).toHaveBeenCalledWith(
			'nextcloudOAuth2Api',
			expect.anything(),
		);
	});
});
