import type { IcsProperty } from '../types';
import { IcsDateValue } from './IcsDateValue';

const DURATION_PATTERN = /^([+-])?P(?:(\d+)W|(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/;

function count(value: string | undefined): number {
	return value === undefined ? 0 : Number(value);
}

/**
 * Immutable RFC 5545 `dur-value` (`[+-]P…W` / `P…DT…H…M…S`).
 *
 * Days and weeks are nominal; time-of-day parts are added to wall-clock digits by `addTo`.
 */
export class IcsDuration {
	readonly negative: boolean;
	readonly weeks: number;
	readonly days: number;
	readonly hours: number;
	readonly minutes: number;
	readonly seconds: number;

	private constructor(
		negative: boolean,
		weeks: number,
		days: number,
		hours: number,
		minutes: number,
		seconds: number,
	) {
		this.negative = negative;
		this.weeks = weeks;
		this.days = days;
		this.hours = hours;
		this.minutes = minutes;
		this.seconds = seconds;
		Object.freeze(this);
	}

	static parse(value: string): IcsDuration {
		const trimmed = value.trim();
		const match = trimmed.match(DURATION_PATTERN);
		const hasAnyComponent =
			match !== null &&
			[match[2], match[3], match[4], match[5], match[6]].some((v) => v !== undefined);
		const hasTrailingT =
			match !== null &&
			trimmed.includes('T') &&
			match[4] === undefined &&
			match[5] === undefined &&
			match[6] === undefined;
		if (!match || !hasAnyComponent || hasTrailingT) {
			throw new Error(`Invalid DURATION value: ${value}`);
		}
		return new IcsDuration(
			match[1] === '-',
			count(match[2]),
			count(match[3]),
			count(match[4]),
			count(match[5]),
			count(match[6]),
		);
	}

	toIcsValue(): string {
		const sign = this.negative ? '-' : '';
		if (
			this.weeks > 0 &&
			this.days === 0 &&
			this.hours === 0 &&
			this.minutes === 0 &&
			this.seconds === 0
		) {
			return `${sign}P${this.weeks}W`;
		}
		let out = `${sign}P`;
		if (this.days > 0) out += `${this.days}D`;
		if (this.hours > 0 || this.minutes > 0 || this.seconds > 0) {
			out += 'T';
			if (this.hours > 0) out += `${this.hours}H`;
			if (this.minutes > 0) out += `${this.minutes}M`;
			if (this.seconds > 0) out += `${this.seconds}S`;
		}
		return out === `${sign}P` ? `${sign}PT0S` : out;
	}

	/** True when the sign is positive and the duration is non-zero. */
	isPositive(): boolean {
		return !this.negative && this.totalSeconds() > 0;
	}

	/** True when the duration has no time-of-day component (days/weeks only). */
	isWholeDays(): boolean {
		return this.hours === 0 && this.minutes === 0 && this.seconds === 0;
	}

	/**
	 * Add this duration to an ICS date value.
	 * Days and weeks are nominal; hours, minutes and seconds are added to wall-clock digits
	 * (no timezone-aware arithmetic), so a TZID value across a DST change is off by the shift;
	 * #60/#121's toInstant() is the trigger to fix it (accepted limit S5).
	 * On a DATE, time-of-day parts are rounded up to whole days.
	 */
	addTo(value: IcsDateValue): IcsDateValue {
		const sign = this.negative ? -1 : 1;
		const wholeDays = this.weeks * 7 + this.days;
		const timeSeconds = this.hours * 3600 + this.minutes * 60 + this.seconds;

		if (value.kind === 'date') {
			const extraDays = timeSeconds > 0 ? Math.ceil(timeSeconds / 86400) : 0;
			return value.addDays(sign * (wholeDays + extraDays));
		}

		const baseMs = value.wallClockAsUtcMs();
		const shifted = new Date(baseMs + sign * (wholeDays * 86400 + timeSeconds) * 1000);
		const y = String(shifted.getUTCFullYear()).padStart(4, '0');
		const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
		const d = String(shifted.getUTCDate()).padStart(2, '0');
		const h = String(shifted.getUTCHours()).padStart(2, '0');
		const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
		const s = String(shifted.getUTCSeconds()).padStart(2, '0');
		const digits = `${y}${mo}${d}T${h}${mi}${s}`;
		const params = value.tzid ? [{ name: 'TZID', value: value.tzid }] : [];
		const prop: IcsProperty = {
			name: 'DTSTART',
			params,
			value: value.kind === 'utc' ? `${digits}Z` : digits,
		};
		const result = IcsDateValue.fromProperty(prop);
		if (!result) {
			throw new Error(`Could not apply duration to value: ${value.toIcsValue()}`);
		}
		return result;
	}

	private totalSeconds(): number {
		return (
			((this.weeks * 7 + this.days) * 24 + this.hours) * 3600 + this.minutes * 60 + this.seconds
		);
	}
}
