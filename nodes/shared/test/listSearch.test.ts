import { toListSearchResult } from '../listSearch';

const options = [
	{ name: 'Personal', value: 'personal' },
	{ name: 'Contact Birthdays', value: 'contact_birthdays' },
	{ name: 'Deck: Board A', value: 'deck-board-a' },
];

describe('toListSearchResult', () => {
	it('keeps options whose name contains a partial, different-case filter', () => {
		expect(toListSearchResult(options, 'BIRTH')).toEqual({
			results: [{ name: 'Contact Birthdays', value: 'contact_birthdays' }],
		});
	});

	it('ignores surrounding spaces in the filter', () => {
		expect(toListSearchResult(options, '  deck  ')).toEqual({
			results: [{ name: 'Deck: Board A', value: 'deck-board-a' }],
		});
	});

	it('returns no results when nothing matches', () => {
		expect(toListSearchResult(options, 'missing')).toEqual({ results: [] });
	});

	it('keeps every option in order when the filter is empty, whitespace or missing', () => {
		const all = { results: options };
		expect(toListSearchResult(options, '')).toEqual(all);
		expect(toListSearchResult(options, '   ')).toEqual(all);
		expect(toListSearchResult(options)).toEqual(all);
	});
});
