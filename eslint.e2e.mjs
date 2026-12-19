/**
 * The e2e harness is a dev-only test runner (never published: package `files` is dist).
 * The community-node rules guard code that ships to n8n Cloud, so they do not apply to it.
 * Shared by eslint.config.mjs and eslint.safety.config.mjs.
 */
export const e2eOverrides = {
	files: ['test/e2e/**/*.ts'],
	rules: {
		'@n8n/community-nodes/no-restricted-globals': 'off',
		'@n8n/community-nodes/no-restricted-imports': 'off',
		'@n8n/community-nodes/no-dangerous-functions': 'off',
		'@n8n/community-nodes/require-node-api-error': 'off',
		'@n8n/community-nodes/no-hardcoded-secrets': 'off',
	},
};
