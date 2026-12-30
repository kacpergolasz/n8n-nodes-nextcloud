import { validateSharePassword } from '../GenericFunctions';
import type { NextcloudRequestContext } from '../../shared/requestContext';

function expectValidateRequest(http: ReturnType<typeof vi.fn>, password: string) {
	expect(http).toHaveBeenCalledTimes(1);
	const [credentialName, options] = http.mock.calls[0] as [
		string,
		{
			method: string;
			url: string;
			headers: Record<string, string>;
			json: boolean;
			body: unknown;
		},
	];
	expect(credentialName).toBe('nextcloudApi');
	expect(options.method).toBe('POST');
	expect(options.url).toBe(
		'https://cloud.example.com/ocs/v2.php/apps/password_policy/api/v1/validate?format=json',
	);
	expect(options.headers).toEqual({
		'OCS-APIRequest': 'true',
		Accept: 'application/json',
		'Content-Type': 'application/json',
	});
	expect(options.json).toBe(true);
	expect(options.body).toEqual({ password, context: 'sharing' });
}

function makeContext(
	httpRequestWithAuthentication: ReturnType<typeof vi.fn>,
): NextcloudRequestContext {
	return {
		getNodeParameter: (name: string, _index: number, defaultValue?: unknown) =>
			name === 'authentication' ? 'basicAuth' : defaultValue,
		getCredentials: async () => ({
			baseUrl: 'https://cloud.example.com',
			username: 'alice',
			appPassword: 'secret',
		}),
		helpers: {
			httpRequestWithAuthentication,
		},
	} as unknown as NextcloudRequestContext;
}

describe('validateSharePassword', () => {
	it('fail-opens when password_policy endpoint returns 404', async () => {
		const http = vi.fn().mockRejectedValue({ statusCode: 404, message: 'Not found' });
		await expect(validateSharePassword(makeContext(http), 'LiveTestPw1!')).resolves.toBeUndefined();
		expectValidateRequest(http, 'LiveTestPw1!');
	});

	it('fail-closes on transport/5xx errors', async () => {
		const http = vi.fn().mockRejectedValue({ statusCode: 503, message: 'Unavailable' });
		await expect(validateSharePassword(makeContext(http), 'LiveTestPw1!')).resolves.toMatch(
			/Could not validate share password.*HTTP 503/,
		);
		expectValidateRequest(http, 'LiveTestPw1!');
	});

	it('fail-closes when the request fails without a status code', async () => {
		const http = vi.fn().mockRejectedValue(new Error('network down'));
		await expect(validateSharePassword(makeContext(http), 'LiveTestPw1!')).resolves.toMatch(
			/Could not validate share password against the server password policy/,
		);
		expectValidateRequest(http, 'LiveTestPw1!');
	});

	it('returns policy reason when validation fails', async () => {
		const http = vi.fn().mockResolvedValue({
			ocs: {
				meta: { status: 'ok', statuscode: 200 },
				data: { passed: false, reason: 'Password too short' },
			},
		});
		await expect(validateSharePassword(makeContext(http), 'short')).resolves.toBe(
			'Password too short',
		);
		expectValidateRequest(http, 'short');
	});
});
