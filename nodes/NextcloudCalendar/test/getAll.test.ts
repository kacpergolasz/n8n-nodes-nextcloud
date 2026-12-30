import { buildListEventsRequest } from '../resources/event/getAll';

describe('buildListEventsRequest', () => {
	it('uses PROPFIND when no time bounds are set', () => {
		const req = buildListEventsRequest(null, null);
		expect(req.method).toBe('PROPFIND');
		expect(req.body).toContain('d:propfind');
		expect(req.body).not.toContain('time-range');
	});

	it('uses REPORT calendar-query with time-range when bounds are set', () => {
		const after = Date.parse('2026-07-01T00:00:00.000Z');
		const before = Date.parse('2026-07-31T23:59:59.000Z');
		const req = buildListEventsRequest(after, before);

		expect(req.method).toBe('REPORT');
		expect(req.body).toContain('calendar-query');
		expect(req.body).toContain('start="20260701T000000Z"');
		// end is exclusive in CalDAV; inclusive Before is expressed as +1s
		expect(req.body).toContain('end="20260801T000000Z"');
	});

	it('allows open-ended after-only and before-only ranges', () => {
		const afterOnly = buildListEventsRequest(Date.parse('2026-07-01T00:00:00.000Z'), null);
		expect(afterOnly.body).toContain('start="20260701T000000Z"');
		expect(afterOnly.body).not.toMatch(/\send="/);

		const beforeOnly = buildListEventsRequest(null, Date.parse('2026-07-01T00:00:00.000Z'));
		expect(beforeOnly.body).toContain('end="20260701T000001Z"');
		expect(beforeOnly.body).not.toMatch(/\sstart="/);
	});
});
