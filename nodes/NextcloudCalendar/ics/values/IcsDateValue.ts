import type { IcsParam, IcsProperty } from '../types';

export type IcsDateKind = 'date' | 'utc' | 'floating';

export type IcsDateMode = {
	allDay: boolean;
	tzid?: string;
};

const DATE_PATTERN = /^\d{8}$/;
const DATE_TIME_PATTERN = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/;
const FLOATING_DATE_TIME_PATTERN = /^\d{8}T\d{6}$/;

function hasExplicitUtcOrOffset(iso: string): boolean {
	return /Z$/i.test(iso) || /[+-]\d{2}:?\d{2}$/.test(iso);
}

function normalizeTzid(tzid: string | undefined): string | undefined {
	const trimmed = tzid?.trim();
	return trimmed ? trimmed : undefined;
}

function readTzid(params: IcsParam[]): string | undefined {
	const found = params.find((p) => p.name.toUpperCase() === 'TZID');
	return normalizeTzid(found?.value);
}

function isIntlTimeZone(tzid: string): boolean {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: tzid });
		return true;
	} catch {
		return false;
	}
}

function formatInstantAsFloatingInTzid(date: Date, tzid: string): string {
	if (!isIntlTimeZone(tzid)) {
		throw new Error(`Invalid timezone for ICS conversion: ${tzid}`);
	}
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: tzid,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(date);
	const get = (type: Intl.DateTimeFormatPartTypes): string =>
		parts.find((p) => p.type === type)?.value ?? '';
	return `${get('year')}${get('month')}${get('day')}T${get('hour')}${get('minute')}${get('second')}`;
}

function floatingDigits(iso: string, errorIso: string): string {
	const floating = iso.trim().replace(/[-:]/g, '').replace(/\.\d+/, '');
	if (!FLOATING_DATE_TIME_PATTERN.test(floating)) {
		throw new Error(`Invalid floating datetime for ICS conversion: ${errorIso}`);
	}
	return floating;
}

/**
 * Immutable RFC 5545 DATE / DATE-TIME value.
 *
 * The only code that parses, formats, compares or shifts ICS date values.
 * Kinds: `date` (all-day `YYYYMMDD`), `utc` (`…Z`), `floating` (optional TZID).
 */
export class IcsDateValue {
	readonly kind: IcsDateKind;
	/** `YYYYMMDD` for dates, `YYYYMMDDTHHMMSS` for date-times (without trailing `Z`). */
	readonly digits: string;
	readonly tzid?: string;

	private constructor(kind: IcsDateKind, digits: string, tzid: string | undefined) {
		this.kind = kind;
		this.digits = digits;
		this.tzid = normalizeTzid(tzid);
		Object.freeze(this);
	}

	/**
	 * Parse a DTSTART / DTEND / DTSTAMP-style property. Returns undefined when unparseable.
	 * The kind comes from the value's shape only: a `VALUE=DATE` param on a DATE-TIME value
	 * gives `floating`. Update's all-day detection (`isAllDayProp`) also honours the param;
	 * the characterization suite locks that case.
	 */
	static fromProperty(prop: IcsProperty): IcsDateValue | undefined {
		const value = prop.value.trim();
		const tzid = readTzid(prop.params);
		if (DATE_PATTERN.test(value)) {
			return new IcsDateValue('date', value, tzid);
		}
		const match = value.match(DATE_TIME_PATTERN);
		if (!match) return undefined;
		const digits = `${match[1]}${match[2]}${match[3]}T${match[4]}${match[5]}${match[6]}`;
		if (match[7] === 'Z') {
			return new IcsDateValue('utc', digits, tzid);
		}
		return new IcsDateValue('floating', digits, tzid);
	}

	/** TZID param of a property, read even when its value does not parse (Get, Update). */
	static tzidFromParams(params: IcsParam[]): string | undefined {
		return readTzid(params);
	}

	/**
	 * Reject a timezone typed by the user that would corrupt the event: TZID is written as a bare
	 * param, so a line break or a delimiter adds content, and an offset such as `+02:00` is not a name.
	 * Other names are kept, because Outlook ones ("W. Europe Standard Time") are in use; only
	 * converting an instant needs Intl to know them. A TZID already stored in the event is not
	 * checked: quoted names are legal there.
	 */
	static assertTimezoneInput(tzid: string): void {
		if (/^[+-]|[\p{Cc}":;,]/u.test(tzid)) {
			throw new Error(
				'Timezone must be a timezone name such as Europe/Warsaw, without line breaks, quotes, colons, semicolons or commas.',
			);
		}
	}

	/** Convert an n8n ISO-8601-like dateTime input to an ICS value using the given mode. */
	static fromInput(iso: string, mode: IcsDateMode): IcsDateValue {
		const trimmed = iso.trim();
		if (mode.allDay) {
			const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
			if (m) return new IcsDateValue('date', `${m[1]}${m[2]}${m[3]}`, undefined);
			if (DATE_PATTERN.test(trimmed)) return new IcsDateValue('date', trimmed, undefined);
			const datePart = IcsDateValue.fromIsoDateTime(trimmed).digits.slice(0, 8);
			if (DATE_PATTERN.test(datePart)) return new IcsDateValue('date', datePart, undefined);
			throw new Error(`Invalid date for all-day conversion: ${iso}`);
		}

		const tzid = normalizeTzid(mode.tzid);
		if (tzid) {
			if (hasExplicitUtcOrOffset(trimmed)) {
				const date = new Date(trimmed);
				if (Number.isNaN(date.getTime())) {
					throw new Error(`Invalid datetime for timezone conversion: ${iso}`);
				}
				return new IcsDateValue('floating', formatInstantAsFloatingInTzid(date, tzid), tzid);
			}
			// Floating wall-clock input keeps its digits and is bound to the target TZID.
			return new IcsDateValue('floating', floatingDigits(trimmed, trimmed), tzid);
		}

		return IcsDateValue.fromIsoDateTime(iso);
	}

	private static fromIsoDateTime(iso: string): IcsDateValue {
		const trimmed = iso.trim();
		if (hasExplicitUtcOrOffset(trimmed)) {
			const date = new Date(trimmed);
			if (Number.isNaN(date.getTime())) {
				throw new Error(`Invalid datetime for ICS conversion: ${iso}`);
			}
			return IcsDateValue.fromInstant(date);
		}
		return new IcsDateValue('floating', floatingDigits(trimmed, iso), undefined);
	}

	/** UTC kind from a JS instant (DTSTAMP, CalDAV time-range stamps). */
	static fromInstant(date: Date): IcsDateValue {
		const utc = date
			.toISOString()
			.replace(/[-:]/g, '')
			.replace(/\.\d{3}Z$/, 'Z');
		return new IcsDateValue('utc', utc.slice(0, -1), undefined);
	}

	/** Raw ICS value (`YYYYMMDD`, `…Z`, or floating `…`). */
	toIcsValue(): string {
		return this.kind === 'utc' ? `${this.digits}Z` : this.digits;
	}

	/** Serialize as an ICS property with its RFC 5545 params (`VALUE=DATE` / `TZID=`). */
	toProperty(name: string): IcsProperty {
		if (this.kind === 'date') {
			return {
				name,
				params: [{ name: 'VALUE', value: 'DATE' }],
				value: this.digits,
			};
		}
		if (this.kind === 'floating' && this.tzid) {
			return {
				name,
				params: [{ name: 'TZID', value: this.tzid }],
				value: this.digits,
			};
		}
		return { name, params: [], value: this.toIcsValue() };
	}

	/** GET projection string: `YYYY-MM-DDT00:00:00Z` / `…Z` / floating `YYYY-MM-DDTHH:mm:ss`. */
	toGetOutput(): string {
		const y = this.digits.slice(0, 4);
		const mo = this.digits.slice(4, 6);
		const d = this.digits.slice(6, 8);
		if (this.kind === 'date') {
			return `${y}-${mo}-${d}T00:00:00Z`;
		}
		const h = this.digits.slice(9, 11);
		const mi = this.digits.slice(11, 13);
		const s = this.digits.slice(13, 15);
		return `${y}-${mo}-${d}T${h}:${mi}:${s}${this.kind === 'utc' ? 'Z' : ''}`;
	}

	/**
	 * Re-express this value in the target mode, keeping today's wall-clock semantics.
	 * `date` values cannot become timed through this method (callers guard before calling).
	 */
	withMode(mode: IcsDateMode): IcsDateValue {
		// The target mode decides the TZID: a stored TZID the caller does not pass is dropped,
		// as the pre-value-type ISO round-trip did (Update passes DTSTART's TZID to keep it).
		if (mode.allDay) {
			if (this.kind === 'date' && !this.tzid) return this;
			return new IcsDateValue('date', this.digits.slice(0, 8), undefined);
		}
		if (this.kind === 'date') {
			throw new Error('Cannot convert an all-day DATE value to a timed DATE-TIME');
		}
		if (this.kind === 'utc') {
			// Through the input rules, so an impossible stored instant (month 13, second 60) is
			// rejected instead of being rolled over to another date.
			return IcsDateValue.fromInput(this.toGetOutput(), mode);
		}
		const tzid = normalizeTzid(mode.tzid);
		if (!tzid) {
			// No TZID target: floating digits stay as they are, without a TZID.
			return this.tzid ? new IcsDateValue(this.kind, this.digits, undefined) : this;
		}
		// Floating wall-clock digits are rebound to the target TZID unchanged.
		return new IcsDateValue('floating', this.digits, tzid);
	}

	/** DATE only: add calendar days (UTC arithmetic so the host timezone cannot leak). */
	addDays(days: number): IcsDateValue {
		if (this.kind !== 'date') {
			throw new Error('addDays is only supported for DATE values');
		}
		const y = Number(this.digits.slice(0, 4));
		const m = Number(this.digits.slice(4, 6));
		const d = Number(this.digits.slice(6, 8));
		const next = new Date(Date.UTC(y, m - 1, d + days));
		// A huge stored DURATION can leave the four-digit years ICS can hold (or give NaN).
		const nextYear = next.getUTCFullYear();
		if (!(nextYear >= 0 && nextYear <= 9999)) {
			throw new Error('Date is out of range: the year must be between 0000 and 9999.');
		}
		const yy = String(nextYear).padStart(4, '0');
		const mm = String(next.getUTCMonth() + 1).padStart(2, '0');
		const dd = String(next.getUTCDate()).padStart(2, '0');
		return new IcsDateValue('date', `${yy}${mm}${dd}`, undefined);
	}

	/** Kind + TZID + digits, matching normalizeDateProp change detection. */
	equals(other: IcsDateValue): boolean {
		return (
			this.kind === other.kind &&
			(this.tzid ?? '') === (other.tzid ?? '') &&
			this.digits === other.digits
		);
	}

	/**
	 * True when this value is later than `other`.
	 * Legacy rule kept from icsDateTimeCompareKey: utc vs floating compares digits with Z
	 * ignored; only a date vs date-time pair throws (no caller produces it).
	 */
	isAfter(other: IcsDateValue): boolean {
		if ((this.kind === 'date') !== (other.kind === 'date')) {
			throw new Error('Cannot compare an all-day DATE value with a DATE-TIME value');
		}
		return this.digits > other.digits;
	}

	/** Today's parseDtStartFromIcs arithmetic: wall-clock digits treated as UTC milliseconds. */
	wallClockAsUtcMs(): number {
		const y = Number(this.digits.slice(0, 4));
		const m = Number(this.digits.slice(4, 6)) - 1;
		const d = Number(this.digits.slice(6, 8));
		if (this.kind === 'date') {
			return Date.UTC(y, m, d, 0, 0, 0, 0);
		}
		const h = Number(this.digits.slice(9, 11));
		const mi = Number(this.digits.slice(11, 13));
		const s = Number(this.digits.slice(13, 15));
		return Date.UTC(y, m, d, h, mi, s, 0);
	}
}
