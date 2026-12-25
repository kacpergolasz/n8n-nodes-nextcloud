import type { NextcloudEventInput } from '../EventInterface';
import { escapeIcsTextValue } from './text';
import { serializeIcs } from './serialize';
import type { IcsComponent, IcsProperty } from './types';
import { IcsDateValue } from './values/IcsDateValue';
import { resolveEventRange } from './values/eventRange';

function sanitizeFileNamePart(value: string): string {
	return value.replace(/[^a-zA-Z0-9_-]/g, '-');
}

function textProp(name: string, value: string): IcsProperty {
	return { name, params: [], value: escapeIcsTextValue(value) };
}

function rawProp(name: string, value: string): IcsProperty {
	return { name, params: [], value };
}

/**
 * Build a minimal VCALENDAR/VEVENT AST for Create.
 * Omits DESCRIPTION / LOCATION unless the caller set a non-empty value.
 */
export function buildMinimalEventCalendar(input: NextcloudEventInput, uid?: string): IcsComponent {
	const uidValue = uid ?? `${Date.now()}-${sanitizeFileNamePart(input.summary)}@n8n-nextcloud`;
	const start = IcsDateValue.fromInput(input.start, { allDay: false });
	const end = IcsDateValue.fromInput(input.end, { allDay: false });
	const range = resolveEventRange(start, end);

	const properties: IcsProperty[] = [
		rawProp('UID', uidValue),
		IcsDateValue.fromInstant(new Date()).toProperty('DTSTAMP'),
		range.start.toProperty('DTSTART'),
		range.end.toProperty('DTEND'),
		textProp('SUMMARY', input.summary),
	];

	if (input.description !== undefined && input.description.length > 0) {
		properties.push(textProp('DESCRIPTION', input.description));
	}
	if (input.location !== undefined && input.location.length > 0) {
		properties.push(textProp('LOCATION', input.location));
	}

	const vevent: IcsComponent = {
		name: 'VEVENT',
		properties,
		components: [],
	};

	return {
		name: 'VCALENDAR',
		properties: [
			rawProp('VERSION', '2.0'),
			rawProp('PRODID', '-//n8n//Nextcloud Calendar Node//EN'),
		],
		components: [vevent],
	};
}

/** Create-path facade: minimal AST → folded ICS string. */
export function buildICalendarPayload(input: NextcloudEventInput, uid?: string): string {
	return serializeIcs(buildMinimalEventCalendar(input, uid));
}
