import type { NextcloudBasicCredentialBag } from '../../../shared/nextcloudCredentials';

export interface ItemOperationContext {
	itemIndex: number;
	credentials: NextcloudBasicCredentialBag;
}
