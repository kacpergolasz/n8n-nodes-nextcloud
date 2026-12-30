import { deckStackSchema } from '../repositories/DeckStack.repository';

const liveCreateStackWithoutCards = {
	id: 3,
	title: 'To do',
	boardId: 12,
	order: 0,
	deletedAt: 0,
	lastModified: 1627986420,
};

describe('deckStackSchema', () => {
	it('defaults missing cards to [] on stack create payloads', () => {
		expect(deckStackSchema.parse(liveCreateStackWithoutCards)).toMatchObject({
			id: 3,
			title: 'To do',
			cards: [],
		});
	});

	it('accepts embedded cards when present', () => {
		expect(
			deckStackSchema.parse({
				...liveCreateStackWithoutCards,
				cards: [],
			}),
		).toMatchObject({ cards: [] });
	});
});
