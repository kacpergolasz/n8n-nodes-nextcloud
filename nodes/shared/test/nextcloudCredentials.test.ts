import type { IExecuteFunctions, ILoadOptionsFunctions, IPollFunctions } from 'n8n-workflow';

import {
	parseBasicNextcloudCredentials,
	parseNextcloudCredential,
	readAuthenticationMode,
	toScrubSecretsInput,
} from '../nextcloudCredentials';

describe('nextcloudCredentials', () => {
	it('parses basic auth credentials and normalizes the base URL', () => {
		expect(
			parseNextcloudCredential('nextcloudApi', {
				baseUrl: 'https://cloud.example.com/',
				username: 'ncuser',
				appPassword: 'app-secret',
			}),
		).toEqual({
			authentication: 'basicAuth',
			credentialName: 'nextcloudApi',
			baseUrl: 'https://cloud.example.com',
			username: 'ncuser',
			appPassword: 'app-secret',
		});
	});

	it('parses OAuth2 credentials and lifts oauthTokenData into token fields', () => {
		expect(
			parseNextcloudCredential('nextcloudOAuth2Api', {
				baseUrl: 'https://cloud.example.com/',
				username: 'ncuser',
				clientSecret: 'client-secret',
				oauthTokenData: {
					access_token: 'access-token',
					refresh_token: 'refresh-token',
					unknown_field: 'ignored',
				},
			}),
		).toEqual({
			authentication: 'oAuth2',
			credentialName: 'nextcloudOAuth2Api',
			baseUrl: 'https://cloud.example.com',
			username: 'ncuser',
			clientSecret: 'client-secret',
			accessToken: 'access-token',
			refreshToken: 'refresh-token',
		});
	});

	it('parses a basic-auth credential bag for suite nodes', () => {
		expect(
			parseBasicNextcloudCredentials({
				baseUrl: 'https://cloud.example.com/',
				username: 'ncuser',
				appPassword: 'app-secret',
			}),
		).toEqual({
			baseUrl: 'https://cloud.example.com',
			username: 'ncuser',
			appPassword: 'app-secret',
		});
	});

	it('defaults missing optional OAuth2 fields to empty strings', () => {
		expect(
			parseNextcloudCredential('nextcloudOAuth2Api', {
				baseUrl: 'https://cloud.example.com',
				username: 'ncuser',
			}),
		).toEqual({
			authentication: 'oAuth2',
			credentialName: 'nextcloudOAuth2Api',
			baseUrl: 'https://cloud.example.com',
			username: 'ncuser',
			clientSecret: '',
			accessToken: '',
			refreshToken: '',
		});
	});

	it('rejects invalid credentials for the selected mode', () => {
		expect(() =>
			parseNextcloudCredential('nextcloudApi', {
				baseUrl: 'https://cloud.example.com',
				username: 'ncuser',
			}),
		).toThrow('App password is required');

		expect(() =>
			parseNextcloudCredential('nextcloudOAuth2Api', {
				username: 'ncuser',
			}),
		).toThrow('Base URL is required');
	});

	it('reads authentication with the execute-context signature on execute contexts', () => {
		const getNodeParameter = vi.fn(
			(name: string, itemIndex: number, fallback?: unknown) =>
				name === 'authentication' && itemIndex === 0 ? fallback : undefined,
		);
		const context = {
			getInputData: () => [{ json: {} }],
			getNodeParameter,
		} as unknown as IExecuteFunctions;

		expect(readAuthenticationMode(context)).toBe('basicAuth');
		expect(getNodeParameter).toHaveBeenCalledWith('authentication', 0, 'basicAuth');
	});

	it('reads authentication with the fallback signature on poll and load-options contexts', () => {
		const getNodeParameter = vi.fn((name: string, fallback?: unknown) =>
			name === 'authentication' ? fallback : undefined,
		);
		const pollContext = { getNodeParameter } as unknown as IPollFunctions;
		const loadOptionsContext = { getNodeParameter } as unknown as ILoadOptionsFunctions;

		expect(readAuthenticationMode(pollContext)).toBe('basicAuth');
		expect(readAuthenticationMode(loadOptionsContext)).toBe('basicAuth');
		expect(getNodeParameter).toHaveBeenCalledWith('authentication', 'basicAuth');
	});

	it('reads an explicit oAuth2 value in every context', () => {
		const executeContext = {
			getInputData: () => [{ json: {} }],
			getNodeParameter: () => 'oAuth2',
		} as unknown as IExecuteFunctions;
		const pollContext = {
			getNodeParameter: () => 'oAuth2',
		} as unknown as IPollFunctions;

		expect(readAuthenticationMode(executeContext)).toBe('oAuth2');
		expect(readAuthenticationMode(pollContext)).toBe('oAuth2');
	});

	it('builds the scrub secret shape for each auth mode', () => {
		expect(
			toScrubSecretsInput({
				authentication: 'basicAuth',
				credentialName: 'nextcloudApi',
				baseUrl: 'https://cloud.example.com',
				username: 'ncuser',
				appPassword: 'app-secret',
			}),
		).toEqual({ username: 'ncuser', appPassword: 'app-secret' });

		expect(
			toScrubSecretsInput({
				authentication: 'oAuth2',
				credentialName: 'nextcloudOAuth2Api',
				baseUrl: 'https://cloud.example.com',
				username: 'ncuser',
				clientSecret: 'client-secret',
				accessToken: 'access-token',
				refreshToken: 'refresh-token',
			}),
		).toEqual({
			accessToken: 'access-token',
			refreshToken: 'refresh-token',
			clientSecret: 'client-secret',
		});
	});
});
