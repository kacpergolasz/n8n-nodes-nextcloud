import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { getCredentials, loadFolders } from '../GenericFunctions';
import { toScrubSecretsInput } from '../../shared/nextcloudCredentials';
import { nodeApiErrorPayload } from '../../shared/parse';
import { formatNewsAccessErrorMessage, getHttpStatusCode } from '../shared/httpStatus';
import { scrubErrorMessage } from '../shared/scrubSecrets';
import type { ScrubSecretsInput } from '../shared/scrubSecrets';

export async function getFolders(this: ILoadOptionsFunctions): Promise<INodeListSearchResult> {
	try {
		const folders = await loadFolders(this);
		return {
			results: folders.map((folder) => ({ name: folder.name, value: folder.value })),
		};
	} catch (error) {
		let secrets: ScrubSecretsInput | undefined;
		try {
			secrets = toScrubSecretsInput(await getCredentials(this));
		} catch {
			// ignore credential load failures while scrubbing
		}
		const scrubbedMessage = scrubErrorMessage(error, secrets);
		const statusCode = getHttpStatusCode(error);
		const message = formatNewsAccessErrorMessage(statusCode, scrubbedMessage);
		throw new NodeApiError(this.getNode(), nodeApiErrorPayload(message));
	}
}
