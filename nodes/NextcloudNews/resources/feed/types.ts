import type { NextcloudBasicCredentialBag } from '../../../shared/nextcloudCredentials';

export interface FeedOperationContext {
	itemIndex: number;
	credentials: NextcloudBasicCredentialBag;
}
