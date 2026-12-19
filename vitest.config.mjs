import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		globals: true,
		include: ['nodes/**/test/**/*.test.ts'],
		exclude: ['**/*.e2e.test.ts', '**/node_modules/**'],
	},
});
