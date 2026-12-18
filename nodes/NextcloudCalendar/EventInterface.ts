export type {
	NextcloudAuthenticationMode,
	NextcloudCredentialData,
	NextcloudCredentialName,
} from '../shared/nextcloudCredentials';

export type NextcloudCalendarOption = {
	name: string;
	value: string;
};

export type NextcloudEventInput = {
	summary: string;
	description?: string;
	start: string;
	end: string;
	timezone?: string;
	location?: string;
};
