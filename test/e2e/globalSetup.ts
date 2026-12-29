/* eslint-disable @n8n/community-nodes/no-restricted-globals -- dev-only e2e harness, never published (package files: dist) */
import type { TestProject } from 'vitest/node';

import { ensureOwner } from './n8n';
import { compose, ensureApp } from './nextcloud';

export const N8N_URL = 'http://localhost:15678';
export const NEXTCLOUD_URL = 'http://localhost:18080';

declare module 'vitest' {
	export interface ProvidedContext {
		e2e: { n8nUrl: string; nextcloudUrl: string; n8nCookies: Record<string, string> };
	}
}

export default async function setup(project: TestProject) {
	compose('up', '-d', '--wait');
	ensureApp('deck');
	ensureApp('news');
	const owner = await ensureOwner(N8N_URL);
	project.provide('e2e', {
		n8nUrl: N8N_URL,
		nextcloudUrl: NEXTCLOUD_URL,
		n8nCookies: owner.exportCookies(),
	});

	return () => {
		// E2E_KEEP=1 leaves the stack running for debugging.
		if (!process.env.E2E_KEEP) compose('down', '-v');
	};
}
