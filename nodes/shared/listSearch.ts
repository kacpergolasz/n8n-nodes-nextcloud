import type { INodeListSearchResult } from 'n8n-workflow';

export function toListSearchResult(
	options: ReadonlyArray<{ name: string; value: string }>,
	filter?: string,
): INodeListSearchResult {
	const trimmed = filter?.trim();
	const matches = trimmed
		? options.filter((option) => option.name.toLowerCase().includes(trimmed.toLowerCase()))
		: options;

	return {
		results: matches.map((option) => ({ name: option.name, value: option.value })),
	};
}
