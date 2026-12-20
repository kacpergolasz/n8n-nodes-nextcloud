/* eslint-disable @n8n/community-nodes/no-restricted-imports, @n8n/community-nodes/no-restricted-globals -- dev-only fixture tests, never published (package files: dist) */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, expectTypeOf, it } from 'vitest';

import {
	deckBoardSchema,
	type DeckBoard,
} from '../../../nodes/NextcloudDeck/repositories/DeckBoard.repository';
import {
	deckCardSchema,
	type DeckCard,
} from '../../../nodes/NextcloudDeck/repositories/DeckCard.repository';
import {
	deckStackSchema,
	type DeckStack,
} from '../../../nodes/NextcloudDeck/repositories/DeckStack.repository';
import type { DirectoryEntry, ParsedShare } from '../../../nodes/NextcloudFiles/FilesInterface';
import type { NewsFeed, NewsFolder, NewsItem } from '../../../nodes/NextcloudNews/NewsInterface';
import { factories, pinDataTargets, type PinEntityKey } from './factories';
import { serializePinData } from './serialize';

const FIXTURE_ROOT = resolve(process.cwd(), 'test/fixtures/pin-data');
const entityKeys = Object.keys(factories) as PinEntityKey[];

function readFixture(key: PinEntityKey): unknown {
	return JSON.parse(readFileSync(resolve(FIXTURE_ROOT, pinDataTargets[key]), 'utf8'));
}

describe('pin-data fixtures', () => {
	it.each(entityKeys)('committed %s fixture matches factory output', async (key) => {
		const target = resolve(FIXTURE_ROOT, pinDataTargets[key]);

		expect(readFileSync(target, 'utf8')).toBe(await serializePinData(factories[key](), target));
	});

	it.each(entityKeys)('%s fixture has pin-data item shape', (key) => {
		const items = readFixture(key);
		expect(Array.isArray(items)).toBe(true);
		const list = items as unknown[];
		expect(list.length).toBeGreaterThan(0);

		for (const item of list) {
			expect(item).toBeTypeOf('object');
			expect(item).not.toBeNull();
			const record = item as Record<string, unknown>;
			expect(Object.keys(record)).toEqual(['json']);
			expect(record.json).toBeTypeOf('object');
			expect(record.json).not.toBeNull();
			expect(Array.isArray(record.json)).toBe(false);
		}
	});

	it('Deck fixtures parse with the real repository schemas', () => {
		const card = readFixture('deckCard') as Array<{ json: unknown }>;
		const board = readFixture('deckBoard') as Array<{ json: unknown }>;
		const stack = readFixture('deckStack') as Array<{ json: unknown }>;

		expect(() => deckCardSchema.parse(card[0].json)).not.toThrow();
		expect(() => deckBoardSchema.parse(board[0].json)).not.toThrow();
		expect(() => deckStackSchema.parse(stack[0].json)).not.toThrow();
	});

	it('keeps factory return types equal to the entity types', () => {
		expectTypeOf(factories.deckCard()).toEqualTypeOf<DeckCard>();
		expectTypeOf(factories.deckBoard()).toEqualTypeOf<DeckBoard>();
		expectTypeOf(factories.deckStack()).toEqualTypeOf<DeckStack>();
		expectTypeOf(factories.newsItem()).toEqualTypeOf<NewsItem>();
		expectTypeOf(factories.newsFeed()).toEqualTypeOf<NewsFeed>();
		expectTypeOf(factories.newsFolder()).toEqualTypeOf<NewsFolder>();
		expectTypeOf(factories.directoryEntry()).toEqualTypeOf<DirectoryEntry>();
		expectTypeOf(factories.parsedShare()).toEqualTypeOf<ParsedShare>();
	});
});
