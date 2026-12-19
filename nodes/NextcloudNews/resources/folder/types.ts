import type { NextcloudBasicCredentialBag } from '../../../shared/nextcloudCredentials';

export interface FolderOperationContext {
	itemIndex: number;
	credentials: NextcloudBasicCredentialBag;
}
