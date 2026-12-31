import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { toScrubSecretsInput } from '../../shared/nextcloudCredentials';
import { getCredentials, loadBoards } from '../GenericFunctions';
import { nodeApiErrorPayload } from '../../shared/parse';
import { formatDeckAccessErrorMessage, getHttpStatusCode } from '../shared/httpStatus';
import { scrubErrorMessage } from '../shared/scrubSecrets';
import type { ScrubSecretsInput } from '../shared/scrubSecrets';
import { toListSearchResult } from '../../shared/listSearch';

export async function getBoards(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	try {
		const boards = await loadBoards(this);
		return toListSearchResult(boards, filter);
	} catch (error) {
		let secrets: ScrubSecretsInput | undefined;
		try {
			secrets = toScrubSecretsInput(await getCredentials(this));
		} catch {
			// ignore credential load failures while scrubbing
		}
		const scrubbedMessage = scrubErrorMessage(error, secrets);
		const statusCode = getHttpStatusCode(error);
		const message = formatDeckAccessErrorMessage(statusCode, scrubbedMessage);
		throw new NodeApiError(this.getNode(), nodeApiErrorPayload(message));
	}
}
