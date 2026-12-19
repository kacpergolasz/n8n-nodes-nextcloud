import { config } from '@n8n/node-cli/eslint';
import tseslint from 'typescript-eslint';

import { e2eOverrides } from './eslint.e2e.mjs';

/**
 * Stricter overlay on top of the official `@n8n/node-cli` ESLint config.
 * Does not replace `eslint.config.mjs` (Cloud `n8n.strict` stays on the default).
 *
 * Ban: production `as T` / angle-bracket assertions under nodes/ + credentials/.
 * Allow: `as const` (always permitted by consistent-type-assertions).
 * Ignore: tests (and dist via the base config).
 * Boundary: WebDAV/CalDAV methods use `assertHttpMethodIsValid` (no `as` allowlist).
 * Also bans non-null assertions (`!`) via `no-non-null-assertion`.
 * Also bans `getNodeParameter('resource' | 'operation', 0)`: dispatch must read these per
 * item with the loop index (`i` / `itemIndex`), see issue #62.
 */
export default [
	...config,
	e2eOverrides,
	{
		files: ['nodes/**/*.ts', 'credentials/**/*.ts'],
		ignores: ['**/*.test.ts', '**/test/**', '**/__tests__/**'],
		plugins: {
			'@typescript-eslint': tseslint.plugin,
		},
		rules: {
			// `as const` remains allowed with assertionStyle: 'never'
			'@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
			'@typescript-eslint/no-non-null-assertion': 'error',
			'no-restricted-syntax': [
				'error',
				{
					selector:
						"CallExpression[callee.property.name='getNodeParameter'][arguments.0.value=/^(resource|operation)$/][arguments.1.value=0]",
					message:
						"Read 'resource' / 'operation' with the loop index (i / itemIndex), not 0, so each input item is dispatched on its own value (#62).",
				},
			],
		},
	},
];
