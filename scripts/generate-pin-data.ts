/* eslint-disable @n8n/community-nodes/no-restricted-imports, @n8n/community-nodes/no-restricted-globals, no-console -- dev-only fixture generator, never published (package files: dist) */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
	factories,
	pinDataTargets,
	type PinEntityKey,
} from '../test/fixtures/pin-data/factories.ts';
import { serializePinData } from '../test/fixtures/pin-data/serialize.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixtureRoot = join(repoRoot, 'test/fixtures/pin-data');
const entityKeys = Object.keys(factories) as PinEntityKey[];

async function main(): Promise<void> {
	for (const key of entityKeys) {
		const target = join(fixtureRoot, pinDataTargets[key]);
		const content = await serializePinData(factories[key](), target);
		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, content, 'utf8');
		console.log(`wrote test/fixtures/pin-data/${pinDataTargets[key]}`);
	}
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
