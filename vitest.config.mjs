import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		globals: true,
		include: ['nodes/**/test/**/*.test.ts', 'test/fixtures/**/*.test.ts'],
		exclude: ['**/*.e2e.test.ts', '**/node_modules/**'],
		typecheck: {
			enabled: true,
			include: ['test/fixtures/**/*.test.ts'],
			tsconfig: 'tsconfig.typecheck.json',
		},
	},
});
