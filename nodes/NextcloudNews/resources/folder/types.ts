import type { NextcloudCredentialData } from '../../../shared/nextcloudCredentials';

export interface FolderOperationContext {
	itemIndex: number;
	credentials: NextcloudCredentialData;
}
