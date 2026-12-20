import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { toScrubSecretsInput } from '../../shared/nextcloudCredentials';
import { getCredentials, loadBoards } from '../GenericFunctions';
import { nodeApiErrorPayload } from '../../shared/parse';
import { formatDeckAccessErrorMessage, getHttpStatusCode } from '../shared/httpStatus';
import { scrubErrorMessage } from '../shared/scrubSecrets';
import type { ScrubSecretsInput } from '../shared/scrubSecrets';

export async function getBoards(this: ILoadOptionsFunctions): Promise<INodeListSearchResult> {
	try {
		const boards = await loadBoards(this);
		return {
			results: boards.map((board) => ({ name: board.name, value: board.value })),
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
		const message = formatDeckAccessErrorMessage(statusCode, scrubbedMessage);
		throw new NodeApiError(this.getNode(), nodeApiErrorPayload(message));
	}
}
