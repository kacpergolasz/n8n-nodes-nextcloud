import { defineConfig } from 'vitest/config';

// Live suite: boots n8n + Nextcloud in Docker (test/e2e/compose.yml). Run `npm run build` first.
export default defineConfig({
	test: {
		globals: true,
		include: ['test/e2e/**/*.e2e.test.ts'],
		globalSetup: ['test/e2e/globalSetup.ts'],
		testTimeout: 120_000,
		hookTimeout: 600_000,
		fileParallelism: false,
	},
});
