import { z } from 'zod';

import { isPlainObject, parseRequiredString, throwParseError } from './parse';
import type { NextcloudRequestContext } from './requestContext';
import type { ScrubSecretsInput } from './scrubSecrets';

export type NextcloudAuthenticationMode = 'basicAuth' | 'oAuth2';

export type NextcloudCredentialName = 'nextcloudApi' | 'nextcloudOAuth2Api';

export type NextcloudBasicCredentialData = {
	authentication: 'basicAuth';
	credentialName: 'nextcloudApi';
	baseUrl: string;
	username: string;
	appPassword: string;
};

export type NextcloudOAuth2CredentialData = {
	authentication: 'oAuth2';
	credentialName: 'nextcloudOAuth2Api';
	baseUrl: string;
	username: string;
	clientSecret: string;
	accessToken: string;
	refreshToken: string;
};

export type NextcloudCredentialData =
	| NextcloudBasicCredentialData
	| NextcloudOAuth2CredentialData;

function normalizeBaseUrl(baseUrl: string): string {
	return baseUrl.replace(/\/+$/, '');
}

export function resolveCredentialName(authentication: string): NextcloudCredentialName {
	return authentication === 'oAuth2' ? 'nextcloudOAuth2Api' : 'nextcloudApi';
}

const oauthTokenDataSchema = z
	.object({
		access_token: z.string().optional(),
		refresh_token: z.string().optional(),
	})
	.passthrough()
	.optional()
	.transform((tokenData) => ({
		accessToken: tokenData?.access_token ?? '',
		refreshToken: tokenData?.refresh_token ?? '',
	}));

const nextcloudApiCredentialSchema = z.object({
	credentialName: z.literal('nextcloudApi'),
	baseUrl: z
		.string({ required_error: 'Base URL is required' })
		.min(1, 'Base URL is required')
		.transform(normalizeBaseUrl),
	username: z.string({ required_error: 'Username is required' }).min(1, 'Username is required'),
	appPassword: z
		.string({ required_error: 'App password is required' })
		.min(1, 'App password is required'),
});

const nextcloudOAuth2ApiCredentialSchema = z.object({
	credentialName: z.literal('nextcloudOAuth2Api'),
	baseUrl: z
		.string({ required_error: 'Base URL is required' })
		.min(1, 'Base URL is required')
		.transform(normalizeBaseUrl),
	username: z.string({ required_error: 'Username is required' }).min(1, 'Username is required'),
	clientSecret: z
		.string()
		.optional()
		.transform((value) => value ?? ''),
	oauthTokenData: oauthTokenDataSchema,
});

const nextcloudCredentialSchema = z.discriminatedUnion('credentialName', [
	nextcloudApiCredentialSchema,
	nextcloudOAuth2ApiCredentialSchema,
]);

export type NextcloudBasicCredentialBag = {
	baseUrl: string;
	username: string;
	appPassword: string;
};

export function parseNextcloudCredential(
	credentialName: NextcloudCredentialName,
	raw: unknown,
): NextcloudCredentialData {
	const input = isPlainObject(raw) ? { ...raw, credentialName } : { credentialName };
	const result = nextcloudCredentialSchema.safeParse(input);
	if (!result.success) {
		throwParseError(result.error, 'Invalid Nextcloud credentials');
	}

	const parsed = result.data;
	if (parsed.credentialName === 'nextcloudApi') {
		return {
			authentication: 'basicAuth',
			credentialName: parsed.credentialName,
			baseUrl: parsed.baseUrl,
			username: parsed.username,
			appPassword: parsed.appPassword,
		};
	}

	return {
		authentication: 'oAuth2',
		credentialName: parsed.credentialName,
		baseUrl: parsed.baseUrl,
		username: parsed.username,
		clientSecret: parsed.clientSecret,
		accessToken: parsed.oauthTokenData.accessToken,
		refreshToken: parsed.oauthTokenData.refreshToken,
	};
}

export function parseBasicNextcloudCredentials(raw: unknown): NextcloudBasicCredentialBag {
	const parsed = parseNextcloudCredential('nextcloudApi', raw);
	if (parsed.credentialName !== 'nextcloudApi') {
		throw new Error('Invalid Nextcloud credentials');
	}

	return {
		baseUrl: parsed.baseUrl,
		username: parsed.username,
		appPassword: parsed.appPassword,
	};
}

export function parseAuthenticationMode(value: unknown): NextcloudAuthenticationMode {
	return parseRequiredString(value, 'Authentication') === 'oAuth2' ? 'oAuth2' : 'basicAuth';
}

/**
 * Read the Authentication parameter with the right signature for the n8n context:
 * execute contexts take (name, itemIndex, fallback); poll and load-options contexts
 * take (name, fallback).
 */
export function readAuthenticationMode(
	context: NextcloudRequestContext,
): NextcloudAuthenticationMode {
	const value =
		'getInputData' in context
			? context.getNodeParameter('authentication', 0, 'basicAuth')
			: context.getNodeParameter('authentication', 'basicAuth');
	return parseAuthenticationMode(value);
}

export async function getNextcloudCredentials(
	context: NextcloudRequestContext,
): Promise<NextcloudCredentialData> {
	const authentication = readAuthenticationMode(context);
	const credentialName = resolveCredentialName(authentication);
	const raw = await context.getCredentials(credentialName);
	return parseNextcloudCredential(credentialName, raw);
}

/** Convert resolved credentials to the secret shape matching the active auth mode. */
export function toScrubSecretsInput(credentials: NextcloudCredentialData): ScrubSecretsInput {
	if (credentials.authentication === 'oAuth2') {
		return {
			accessToken: credentials.accessToken,
			refreshToken: credentials.refreshToken,
			clientSecret: credentials.clientSecret,
		};
	}

	return {
		username: credentials.username,
		appPassword: credentials.appPassword,
	};
}
