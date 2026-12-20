import type { NextcloudCredentialData } from '../../../shared/nextcloudCredentials';

export interface ItemOperationContext {
	itemIndex: number;
	credentials: NextcloudCredentialData;
}
