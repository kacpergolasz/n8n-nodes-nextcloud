import type { IcsDateValue } from './IcsDateValue';

/**
 * Enforce the RFC 5545 exclusive DTEND rule in one place:
 * - for all-day, an End on the same date as Start becomes Start + 1 day;
 * - then End must be after Start.
 */
export function resolveEventRange(
	start: IcsDateValue,
	end: IcsDateValue,
): { start: IcsDateValue; end: IcsDateValue } {
	let resolvedEnd = end;
	if (start.kind === 'date' && end.kind === 'date' && start.digits === end.digits) {
		resolvedEnd = start.addDays(1);
	}
	if (!resolvedEnd.isAfter(start)) {
		throw new Error(
			'End must be after Start. Provide an End date/time later than Start ' +
				'(for all-day events, End is exclusive — use the day after the last day of the event).',
		);
	}
	return { start, end: resolvedEnd };
}
