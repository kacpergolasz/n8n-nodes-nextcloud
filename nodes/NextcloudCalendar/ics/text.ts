/** RFC 5545 TEXT and unfolding helpers for Calendar ICS. */

/** RFC 5545 line folding: remove CRLF followed by a single space or tab. */
export function unfoldIcsContent(content: string): string {
	return content.replace(/\r?\n[ \t]/g, '');
}

/** RFC 5545 TEXT: escape `\`, `;`, `,`, and newlines (CR/LF → `\n`). */
export function escapeIcsTextValue(value: string): string {
	return value
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r\n|\n|\r/g, '\\n');
}

export function unescapeIcsText(value: string): string {
	return value.replace(/\\([\\,;nN])/g, (_, ch: string) => {
		if (ch === 'n' || ch === 'N') return '\n';
		return ch;
	});
}
