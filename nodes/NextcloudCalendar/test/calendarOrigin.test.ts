import type { IExecuteFunctions } from 'n8n-workflow';

import { NextcloudCalendar } from '../NextcloudCalendar.node';

const PATH = '/remote.php/dav/calendars/alice/personal/';

function createMockContext(calendar: string, operation: string, authentication: string) {
	const httpRequestWithAuthentication = vi.fn(async () => '');
	const parameters: Record<string, unknown> = {
		authentication,
		operation,
		calendar,
		eventId: 'event-id',
		summary: 'S',
		start: '2026-05-11T10:00:00Z',
		end: '2026-05-11T11:00:00Z',
		updateFields: { summary: 'S' },
		returnAll: true,
	};
	const context = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name: string, _index?: number, fallback?: unknown) =>
			parameters[name] ?? fallback,
		getCredentials: async () => ({
			baseUrl: 'https://cloud.example.com/',
			username: 'alice',
			appPassword: 'secret',
			clientSecret: 'client-secret',
			oauthTokenData: { access_token: 'token' },
		}),
		getNode: () => ({ name: 'Nextcloud Calendar', type: 'nextcloudCalendar' }),
		continueOnFail: () => false,
		helpers: { httpRequestWithAuthentication },
	} as unknown as IExecuteFunctions;
	return { context, httpRequestWithAuthentication };
}

async function run(context: IExecuteFunctions) {
	return await new NextcloudCalendar().execute.call(context);
}

describe('Calendar URL stays on the credential server', () => {
	it.each(['get', 'getAll', 'create', 'update', 'delete'])(
		'%s sends no request to another host',
		async (operation) => {
			for (const authentication of ['basicAuth', 'oAuth2']) {
				const { context, httpRequestWithAuthentication } = createMockContext(
					`https://evil.example${PATH}`,
					operation,
					authentication,
				);

				await expect(run(context)).rejects.toThrow(/same server as the Base URL/);
				expect(httpRequestWithAuthentication).not.toHaveBeenCalled();
			}
		},
	);

	it.each([
		['credential host as user info', `https://cloud.example.com@evil.example${PATH}`],
		['credential host as a prefix', `https://cloud.example.com.evil.example${PATH}`],
		['plain http', `http://cloud.example.com${PATH}`],
		['another port', `https://cloud.example.com:8443${PATH}`],
		['upper-case scheme', `HTTPS://evil.example${PATH}`],
		['surrounding spaces', `  https://evil.example${PATH}  `],
		['unparseable URL', `https://${PATH}`],
	])('rejects %s', async (_, calendar) => {
		const { context, httpRequestWithAuthentication } = createMockContext(
			calendar,
			'delete',
			'basicAuth',
		);

		await expect(run(context)).rejects.toThrow(/same server as the Base URL/);
		expect(httpRequestWithAuthentication).not.toHaveBeenCalled();
	});

	it.each([
		`https://cloud.example.com${PATH}`,
		`https://CLOUD.example.com:443${PATH}`,
		`//evil.example${PATH}`,
		PATH,
		'personal',
	])('sends the request for %s to the credential host', async (calendar) => {
		const { context, httpRequestWithAuthentication } = createMockContext(
			calendar,
			'delete',
			'basicAuth',
		);

		await run(context);

		expect(httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
		const [, request] = httpRequestWithAuthentication.mock.calls[0] as unknown as [
			string,
			{ url: string },
		];
		expect(new URL(request.url).origin).toBe('https://cloud.example.com');
	});
});
