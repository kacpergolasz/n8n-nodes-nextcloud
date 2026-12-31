import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { getCredentials, loadFolders } from '../../NextcloudNews/GenericFunctions';
import { toScrubSecretsInput } from '../../shared/nextcloudCredentials';
import { nodeApiErrorPayload } from '../../shared/parse';
import {
	formatNewsAccessErrorMessage,
	getHttpStatusCode,
} from '../../NextcloudNews/shared/httpStatus';
import { scrubErrorMessage } from '../../NextcloudNews/shared/scrubSecrets';
import type { ScrubSecretsInput } from '../../NextcloudNews/shared/scrubSecrets';
import { toListSearchResult } from '../../shared/listSearch';

export async function getFolders(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	try {
		const folders = await loadFolders(this);
		return toListSearchResult(folders, filter);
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
