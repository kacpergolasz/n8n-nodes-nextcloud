import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { toScrubSecretsInput } from '../../shared/nextcloudCredentials';
import { nodeApiErrorPayload } from '../../shared/parse';
import { getCredentials, loadCalendars } from '../GenericFunctions';
import { scrubErrorMessage } from '../shared/scrubSecrets';
import type { ScrubSecretsInput } from '../shared/scrubSecrets';
import { toListSearchResult } from '../../shared/listSearch';

export async function getCalendars(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	try {
		const calendars = await loadCalendars(this);
		return toListSearchResult(calendars, filter);
	} catch (error) {
		let secrets: ScrubSecretsInput | undefined;
		try {
			secrets = toScrubSecretsInput(await getCredentials(this));
		} catch {
			// ignore credential load failures while scrubbing
		}
		const scrubbedMessage = scrubErrorMessage(error, secrets);
		throw new NodeApiError(this.getNode(), nodeApiErrorPayload(scrubbedMessage));
	}
}
