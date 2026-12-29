import type { EventUpdatePatch } from '../EventInterface';
import { escapeIcsTextValue, unescapeIcsText } from './text';
import { findFirstVEvent } from './parse';
import type { IcsComponent, IcsProperty } from './types';
import type { IcsDateMode } from './values/IcsDateValue';
import { IcsDateValue } from './values/IcsDateValue';
import { IcsDuration } from './values/IcsDuration';
import { resolveEventRange } from './values/eventRange';

export type PatchEventOptions = {
	/** Override "now" for DTSTAMP (tests). */
	now?: Date;
};

export type PatchEventResult = {
	/** Same calendar AST reference (mutated in place). */
	calendar: IcsComponent;
	/** True when any whitelist field value changed after normalize. */
	changed: boolean;
	/** True when SEQUENCE was incremented. */
	sequenceBumped: boolean;
};

function lastProp(vevent: IcsComponent, name: string): IcsProperty | undefined {
	const upper = name.toUpperCase();
	let found: IcsProperty | undefined;
	for (const prop of vevent.properties) {
		if (prop.name.toUpperCase() === upper) found = prop;
	}
	return found;
}

function setProp(vevent: IcsComponent, prop: IcsProperty): void {
	const upper = prop.name.toUpperCase();
	vevent.properties = vevent.properties.filter((p) => p.name.toUpperCase() !== upper);
	vevent.properties.push(prop);
}

/** Update a text property value while preserving existing params (e.g. LANGUAGE, ALTREP). */
function setTextProp(vevent: IcsComponent, name: string, value: string): void {
	const existing = lastProp(vevent, name);
	setProp(vevent, {
		name,
		params: existing?.params ? [...existing.params] : [],
		value,
	});
}

function removeProp(vevent: IcsComponent, name: string): void {
	const upper = name.toUpperCase();
	vevent.properties = vevent.properties.filter((p) => p.name.toUpperCase() !== upper);
}

/**
 * Today's all-day detection also honours a VALUE=DATE param on a DATE-TIME value,
 * which `IcsDateValue.fromProperty` deliberately does not (it reads the value shape).
 */
function isAllDayProp(prop: IcsProperty | undefined): boolean {
	if (!prop) return false;
	if (
		prop.params.some(
			(p) => p.name.toUpperCase() === 'VALUE' && (p.value?.toUpperCase() ?? '') === 'DATE',
		)
	) {
		return true;
	}
	return IcsDateValue.fromProperty(prop)?.kind === 'date';
}

/** True when the stored property already says exactly what `next` would write. */
function isSameDateProp(prop: IcsProperty | undefined, next: IcsDateValue): boolean {
	if (!prop || isAllDayProp(prop) !== (next.kind === 'date')) return false;
	return IcsDateValue.fromProperty(prop)?.equals(next) ?? false;
}

function normalizeText(prop: IcsProperty | undefined): string {
	if (!prop) return '';
	return unescapeIcsText(prop.value);
}

function toDateIso(digits: string): string {
	return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

/**
 * Re-express a stored property in the target mode.
 * Unparseable stored values keep the old raw-input conversion path; a stored DATE
 * under a timed patch keeps the mixed-value error callers saw before the value type.
 */
function existingValueInMode(prop: IcsProperty, mode: IcsDateMode): IcsDateValue {
	const parsed = IcsDateValue.fromProperty(prop);
	if (!parsed) {
		return IcsDateValue.fromInput(prop.value.trim(), mode);
	}
	if (!mode.allDay && parsed.kind === 'date') {
		throw new Error(`Invalid floating datetime for ICS conversion: ${toDateIso(parsed.digits)}`);
	}
	return parsed.withMode(mode);
}

function valueForMode(
	input: string | undefined,
	prop: IcsProperty | undefined,
	name: 'DTSTART' | 'DTEND',
	mode: IcsDateMode,
): IcsDateValue {
	if (input !== undefined) return IcsDateValue.fromInput(input, mode);
	if (prop && prop.value.trim()) return existingValueInMode(prop, mode);
	throw new Error(
		`Cannot apply Start, End, All Day, or Timezone: the event is missing ${name}. ` +
			'Provide the missing value(s) under Update Fields, or ensure the stored ICS includes DTSTART and DTEND.',
	);
}

function readSequence(vevent: IcsComponent): number {
	const seq = lastProp(vevent, 'SEQUENCE');
	if (!seq) return 0;
	const n = parseInt(seq.value.trim(), 10);
	return Number.isFinite(n) ? n : 0;
}

/**
 * Apply a partial Update Fields patch onto the first VEVENT in the calendar AST.
 * Preserves non-whitelist properties and nested components (VALARM, etc.).
 * Always refreshes DTSTAMP. Bumps SEQUENCE only when a whitelist field actually changed.
 * Never modifies UID.
 */
export function patchEventCalendar(
	calendar: IcsComponent,
	patch: EventUpdatePatch,
	options: PatchEventOptions = {},
): PatchEventResult {
	const vevent = findFirstVEvent(calendar);
	if (!vevent) {
		throw new Error('ICS calendar has no VEVENT to update');
	}

	let changed = false;

	if (patch.summary !== undefined) {
		const current = normalizeText(lastProp(vevent, 'SUMMARY'));
		if (current !== patch.summary) {
			setTextProp(vevent, 'SUMMARY', escapeIcsTextValue(patch.summary));
			changed = true;
		}
	}

	if (patch.description !== undefined) {
		const current = normalizeText(lastProp(vevent, 'DESCRIPTION'));
		if (current !== patch.description) {
			if (patch.description === '') {
				removeProp(vevent, 'DESCRIPTION');
			} else {
				setTextProp(vevent, 'DESCRIPTION', escapeIcsTextValue(patch.description));
			}
			changed = true;
		}
	}

	if (patch.location !== undefined) {
		const current = normalizeText(lastProp(vevent, 'LOCATION'));
		if (current !== patch.location) {
			if (patch.location === '') {
				removeProp(vevent, 'LOCATION');
			} else {
				setTextProp(vevent, 'LOCATION', escapeIcsTextValue(patch.location));
			}
			changed = true;
		}
	}

	const touchesDates =
		patch.start !== undefined ||
		patch.end !== undefined ||
		patch.allDay !== undefined ||
		patch.timezone !== undefined;

	if (touchesDates) {
		const curStart = lastProp(vevent, 'DTSTART');
		const curEnd = lastProp(vevent, 'DTEND');
		const curDuration = lastProp(vevent, 'DURATION');
		const curStartTzid = curStart ? IcsDateValue.tzidFromParams(curStart.params) : undefined;
		const currentAllDay = isAllDayProp(curStart);
		const nextAllDay = patch.allDay !== undefined ? patch.allDay : currentAllDay;

		let nextTzid: string | undefined;
		if (nextAllDay) {
			nextTzid = undefined;
		} else if (patch.timezone !== undefined) {
			const trimmed = patch.timezone.trim();
			// Empty/whitespace = omit (keep current TZID), matching Update Fields UI copy.
			if (trimmed.length > 0) IcsDateValue.assertTimezoneInput(trimmed);
			nextTzid = trimmed.length > 0 ? trimmed : curStartTzid;
		} else {
			nextTzid = curStartTzid;
		}

		// All-day DATE values reused as timed DATE-TIME would emit bare YYYYMMDD (invalid RFC 5545).
		if (currentAllDay && !nextAllDay && (patch.start === undefined || patch.end === undefined)) {
			throw new Error(
				'Cannot turn off All Day without Start and End date/times. ' +
					'Provide Start and End under Update Fields as timed values, or leave All Day on.',
			);
		}

		const hasStart = patch.start !== undefined || Boolean(curStart?.value.trim());
		const hasEnd = patch.end !== undefined || Boolean(curEnd?.value.trim());
		const mode: IcsDateMode = { allDay: nextAllDay, tzid: nextTzid };

		if (!hasEnd && curDuration) {
			if (!hasStart) {
				throw new Error(
					'Cannot apply Start, End, All Day, or Timezone: the event is missing DTSTART. ' +
						'Provide the missing value(s) under Update Fields, or ensure the stored ICS includes DTSTART and DTEND.',
				);
			}
			const duration = IcsDuration.parse(curDuration.value);
			if (!duration.isPositive()) {
				throw new Error(
					`Cannot apply Start, End, All Day, or Timezone: the event's DURATION (${curDuration.value.trim()}) must be positive.`,
				);
			}

			const newStart = valueForMode(patch.start, curStart, 'DTSTART', mode);
			if (nextAllDay && !duration.isWholeDays()) {
				// newStart is a DATE here: DURATION is rounded up to whole days, and the stored
				// time of day is not used.
				const range = resolveEventRange(newStart, duration.addTo(newStart));
				if (!isSameDateProp(curStart, range.start)) {
					setProp(vevent, range.start.toProperty('DTSTART'));
					changed = true;
				}
				if (!isSameDateProp(curEnd, range.end)) {
					setProp(vevent, range.end.toProperty('DTEND'));
					changed = true;
				}
				// RFC 5545 forbids DTEND and DURATION on the same VEVENT.
				removeProp(vevent, 'DURATION');
				changed = true;
			} else {
				// Timed → timed, or → all-day with a whole-day DURATION: keep DURATION.
				if (!isSameDateProp(curStart, newStart)) {
					setProp(vevent, newStart.toProperty('DTSTART'));
					changed = true;
				}
				// A blank stored DTEND must not stay next to the kept DURATION.
				if (curEnd) {
					removeProp(vevent, 'DTEND');
					changed = true;
				}
			}
		} else {
			if (!hasStart || !hasEnd) {
				const missing: string[] = [];
				if (!hasStart) missing.push('DTSTART');
				if (!hasEnd) missing.push('DTEND');
				throw new Error(
					`Cannot apply Start, End, All Day, or Timezone: the event is missing ${missing.join(' and ')}. ` +
						'Provide the missing value(s) under Update Fields, or ensure the stored ICS includes DTSTART and DTEND.',
				);
			}

			const newStart = valueForMode(patch.start, curStart, 'DTSTART', mode);
			const newEnd = valueForMode(patch.end, curEnd, 'DTEND', mode);

			const range = resolveEventRange(newStart, newEnd);

			if (!isSameDateProp(curStart, range.start)) {
				setProp(vevent, range.start.toProperty('DTSTART'));
				changed = true;
			}
			if (!isSameDateProp(curEnd, range.end)) {
				setProp(vevent, range.end.toProperty('DTEND'));
				changed = true;
			}

			// RFC 5545 forbids DTEND and DURATION on the same VEVENT.
			if (lastProp(vevent, 'DURATION') && lastProp(vevent, 'DTEND')) {
				removeProp(vevent, 'DURATION');
				changed = true;
			}
		}
	}

	// Always refresh DTSTAMP on write
	setProp(vevent, IcsDateValue.fromInstant(options.now ?? new Date()).toProperty('DTSTAMP'));

	let sequenceBumped = false;
	if (changed) {
		setProp(vevent, {
			name: 'SEQUENCE',
			params: [],
			value: String(readSequence(vevent) + 1),
		});
		sequenceBumped = true;
	}

	return { calendar, changed, sequenceBumped };
}
