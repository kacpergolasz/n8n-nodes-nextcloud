import type { IDataObject, INodeExecutionData } from 'n8n-workflow';

/**
 * Build the item a node returns for a failed input when it continues on fail.
 *
 * n8n routes an item to the error output when `item.error` is set, or when
 * `json.error` is set and every other key of `json` is one of `error`,
 * `message` or `details`. The status code therefore lives under `details`.
 */
export function errorOutputItem(
	message: string,
	statusCode: number | undefined,
	itemIndex: number,
): INodeExecutionData {
	const json: IDataObject = {
		error: message,
		...(statusCode !== undefined ? { details: { statusCode } } : {}),
	};

	return {
		json,
		pairedItem: { item: itemIndex },
	};
}
