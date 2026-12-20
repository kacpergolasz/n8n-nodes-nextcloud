import type { NextcloudCredentialData } from '../../../shared/nextcloudCredentials';

export interface FeedOperationContext {
	itemIndex: number;
	credentials: NextcloudCredentialData;
}
