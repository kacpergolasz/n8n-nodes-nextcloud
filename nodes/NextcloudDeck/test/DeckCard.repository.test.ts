import { deckCardSchema } from '../repositories/DeckCard.repository';

const liveCard = {
	id: 78,
	title: 'tz4',
	description: '',
	stackId: 16,
	type: 'plain',
	owner: { primaryKey: 'test', uid: 'test', displayname: 'Test' },
	order: 0,
	archived: false,
	duedate: '2023-06-06T06:15:30+02:00',
	labels: null,
	assignedUsers: null,
	attachments: null,
	attachmentCount: null,
	commentsUnread: 0,
	overdue: 0,
	createdAt: 1686024933,
	lastModified: 1686024933,
	deletedAt: 0,
	lastEditor: null,
	commentsCount: 0,
};

describe('deckCardSchema', () => {
	it('accepts live GET payloads with extra keys and object owners', () => {
		expect(deckCardSchema.parse(liveCard)).toMatchObject({
			id: 78,
			owner: { uid: 'test' },
			lastEditor: null,
			commentsCount: 0,
		});
	});

	it('accepts unknown fields from newer server versions', () => {
		const parsed = deckCardSchema.parse({ ...liveCard, futureField: 'ignored' });

		expect(parsed).toMatchObject({ id: 78 });
		expect(parsed).not.toHaveProperty('futureField');
	});

	it('accepts CardAssignment-shaped assignedUsers', () => {
		expect(
			deckCardSchema.parse({
				...liveCard,
				assignedUsers: [
					{
						id: 70,
						participant: { primaryKey: 'alice', uid: 'alice', displayname: 'Alice' },
						cardId: 78,
					},
				],
			}),
		).toMatchObject({
			assignedUsers: [{ participant: { uid: 'alice' } }],
		});
	});
});
