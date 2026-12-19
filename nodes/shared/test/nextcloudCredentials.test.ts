import {
	parseBasicNextcloudCredentials,
	parseNextcloudCredential,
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
