const REDACTED = '[REDACTED]';

export type ScrubSecretsInput =
	| {
			username: string;
			appPassword: string;
	  }
	| {
			accessToken: string;
			refreshToken: string;
			clientSecret: string;
	  };

/**
 * Redact Nextcloud credential material from user-visible error strings.
 * Covers Basic Auth, OAuth2 tokens, and URL-embedded credentials.
 */
function getBasicSecrets(secrets?: ScrubSecretsInput) {
	return secrets && 'username' in secrets ? secrets : undefined;
}

function getOAuth2Secrets(secrets?: ScrubSecretsInput) {
	return secrets && 'accessToken' in secrets ? secrets : undefined;
}

export function scrubSecrets(text: string, secrets?: ScrubSecretsInput): string {
	let out = text;

	const basic = getBasicSecrets(secrets);
	const oauth2 = getOAuth2Secrets(secrets);

	const username = basic?.username?.trim() ?? '';
	const appPassword = basic?.appPassword?.trim() ?? '';
	const accessToken = oauth2?.accessToken?.trim() ?? '';
	const refreshToken = oauth2?.refreshToken?.trim() ?? '';
	const clientSecret = oauth2?.clientSecret?.trim() ?? '';

	if (username && appPassword) {
		out = out.split(`${username}:${appPassword}`).join(`${username}:${REDACTED}`);
	}

	if (appPassword) {
		out = out.split(appPassword).join(REDACTED);
	}

	if (accessToken) {
		out = out.split(accessToken).join(REDACTED);
	}

	if (refreshToken) {
		out = out.split(refreshToken).join(REDACTED);
	}

	if (clientSecret) {
		out = out.split(clientSecret).join(REDACTED);
	}

	out = out.replace(/Authorization:\s*Basic\s+\S+/gi, `Authorization: Basic ${REDACTED}`);
	out = out.replace(/\bBasic\s+[A-Za-z0-9+/=_-]{8,}/g, `Basic ${REDACTED}`);
	out = out.replace(/Authorization:\s*Bearer\s+\S+/gi, `Authorization: Bearer ${REDACTED}`);
	out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, `Bearer ${REDACTED}`);

	out = out.replace(
		/(https?:\/\/)([^:/@\s]+):([^@/\s]+)@/gi,
		(_match, protocol: string, user: string) => `${protocol}${user}:${REDACTED}@`,
	);

	return out;
}

export function scrubErrorMessage(error: unknown, secrets?: ScrubSecretsInput): string {
	const message = error instanceof Error ? error.message : String(error);
	return scrubSecrets(message, secrets);
}
