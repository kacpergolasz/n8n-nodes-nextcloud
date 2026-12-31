import { loadReply, runExecute, runListSearch } from '../../shared/test/executeHarness';
import { getFolders } from '../listSearch/getFolders';
import { NextcloudFiles } from '../NextcloudFiles.node';

const BASE = 'https://cloud.example.com';
const DAV_PATH = '/remote.php/dav/files/admin';
const FILES_ROOT = `${BASE}${DAV_PATH}`;
const OCS_SHARES = `${BASE}/ocs/v2.php/apps/files_sharing/api/v1/shares`;
const POLICY_VALIDATE = `${BASE}/ocs/v2.php/apps/password_policy/api/v1/validate?format=json`;

const PROPFIND_HEADERS = {
	Depth: '1',
	'Content-Type': 'application/xml; charset=utf-8',
	Accept: 'application/xml',
};
const OCS_JSON_HEADERS = {
	'OCS-APIRequest': 'true',
	Accept: 'application/json',
};
const OCS_FORM_HEADERS = {
	...OCS_JSON_HEADERS,
	'Content-Type': 'application/x-www-form-urlencoded',
};
const POLICY_HEADERS = {
	'OCS-APIRequest': 'true',
	Accept: 'application/json',
	'Content-Type': 'application/json',
};

const PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:">
	<d:prop>
		<d:getetag />
		<d:getcontenttype />
		<d:getcontentlength />
		<d:getlastmodified />
		<d:resourcetype />
	</d:prop>
</d:propfind>`;

interface RecordedRequest {
	credentialName: string;
	method: string;
	url: string;
	headers?: Record<string, unknown>;
	body?: unknown;
	options: {
		json?: boolean;
		encoding?: string;
		ignoreHttpStatusErrors?: boolean;
	};
}

function locator(value: string) {
	return { mode: 'id', value };
}

function expectRequest(
	request: RecordedRequest,
	expected: {
		method: string;
		url: string;
		headers?: Record<string, unknown>;
		body?: unknown;
		skipBodyCheck?: boolean;
		json?: boolean;
		encoding?: string;
		ignoreHttpStatusErrors?: boolean;
	},
) {
	expect(request.credentialName).toBe('nextcloudApi');
	expect(request.method).toBe(expected.method);
	expect(request.url).toBe(expected.url);
	expect(request.headers).toEqual(expected.headers ?? {});
	if (!expected.skipBodyCheck) {
		if (expected.body === undefined) {
			expect(request.body).toBeUndefined();
		} else {
			expect(request.body).toEqual(expected.body);
		}
	}
	expect(request.options.json).toBe(expected.json ?? false);
	expect(request.options.encoding).toBe(expected.encoding);
	expect(request.options.ignoreHttpStatusErrors).toBe(expected.ignoreHttpStatusErrors);
}

function expectFormBody(request: RecordedRequest, expected: Record<string, string>) {
	expect(typeof request.body).toBe('string');
	const entries = [...new URLSearchParams(request.body as string).entries()];
	expect(entries).toHaveLength(Object.keys(expected).length);
	expect(Object.fromEntries(entries)).toEqual(expected);
}

interface RawShare {
	[key: string]: unknown;
}

interface OcsEnvelope<T> {
	ocs: {
		meta: { status: string; statuscode: number; message?: string | null };
		data: T;
	};
}

// Plain field mapping of the recorded reply. The recorded shares are user shares: their
// null `url`/`token`/`expiration` and empty `note` are left out of the node's output.
function expectedShare(raw: RawShare) {
	return {
		id: Number(raw.id),
		shareType: raw.share_type,
		shareWith: raw.share_with,
		path: raw.path,
		permissions: raw.permissions,
		uidOwner: raw.uid_owner,
		displaynameOwner: raw.displayname_owner,
		itemType: raw.item_type,
		mimetype: raw.mimetype,
	};
}

interface ExpectedEntryMeta {
	path: string;
	basename: string;
	isFolder: boolean;
}

const TAG_PATTERNS: Record<string, RegExp> = {
	href: /<[^>]*:?href[^>]*>([\s\S]*?)<\/[^>]*:?href>/i,
	getcontentlength: /<[^>]*:?getcontentlength[^>]*>([\s\S]*?)<\/[^>]*:?getcontentlength>/i,
	getlastmodified: /<[^>]*:?getlastmodified[^>]*>([\s\S]*?)<\/[^>]*:?getlastmodified>/i,
	getcontenttype: /<[^>]*:?getcontenttype[^>]*>([\s\S]*?)<\/[^>]*:?getcontenttype>/i,
	getetag: /<[^>]*:?getetag[^>]*>([\s\S]*?)<\/[^>]*:?getetag>/i,
};

function tagValue(block: string, tagName: string): string | undefined {
	const pattern = TAG_PATTERNS[tagName];
	if (!pattern) throw new Error(`Unknown tag ${tagName}`);
	const match = block.match(pattern);
	return match?.[1]?.trim();
}

function expectedEntriesFromXml(
	xml: string,
	selfHref: string,
	known: Record<string, ExpectedEntryMeta>,
) {
	const entries = [];
	for (const block of xml.split(/<[^>]*:?response>/i).slice(1)) {
		const href = tagValue(block, 'href');
		if (!href) continue;
		if (href === selfHref) continue;
		const meta = known[href];
		if (!meta) throw new Error(`Unexpected recorded entry ${href}`);

		const sizeRaw = tagValue(block, 'getcontentlength');
		const parsedSize = sizeRaw !== undefined ? Number(sizeRaw) : undefined;
		entries.push({
			href,
			basename: meta.basename,
			path: meta.path,
			isFolder: meta.isFolder,
			size: parsedSize !== undefined && Number.isFinite(parsedSize) ? parsedSize : undefined,
			lastModified: tagValue(block, 'getlastmodified'),
			contentType: tagValue(block, 'getcontenttype'),
			etag: tagValue(block, 'getetag'),
		});
	}
	return entries;
}

const fileUploadReply = loadReply('files', 'file.upload') as unknown;
const fileDownloadBytes = loadReply('files', 'file.download') as Buffer;
const fileCopyReply = loadReply('files', 'file.copy') as unknown;
const fileMoveReply = loadReply('files', 'file.move') as unknown;
const fileDeleteReply = loadReply('files', 'file.delete') as unknown;
const folderCreateReply = loadReply('files', 'folder.create') as unknown;
const folderDeleteReply = loadReply('files', 'folder.delete') as unknown;
const folderCopyReply = loadReply('files', 'folder.copy') as unknown;
const folderMoveReply = loadReply('files', 'folder.move') as unknown;
const folderListXml = loadReply('files', 'folder.list') as string;
const folderListEmptyXml = loadReply('files', 'folder.list.empty') as string;
const folderListPercentXml = loadReply('files', 'folder.list.percent') as string;
const shareCreateRaw = loadReply('files', 'share.create') as OcsEnvelope<RawShare>;
const shareGetRaw = loadReply('files', 'share.get') as OcsEnvelope<RawShare[]>;
const shareListRaw = loadReply('files', 'share.list') as OcsEnvelope<RawShare[]>;
const shareUpdateRaw = loadReply('files', 'share.update') as OcsEnvelope<RawShare>;
const shareDeleteRaw = loadReply('files', 'share.delete') as OcsEnvelope<unknown>;
const validatePassRaw = loadReply('files', 'password.validate.pass') as unknown;
const validateFailRaw = loadReply('files', 'password.validate.fail') as OcsEnvelope<{
	passed?: boolean;
	reason?: string;
}>;

const ROOT_ENTRIES: Record<string, ExpectedEntryMeta> = {
	[`${DAV_PATH}/report.pdf`]: { path: '/report.pdf', basename: 'report.pdf', isFolder: false },
	[`${DAV_PATH}/notes.txt`]: { path: '/notes.txt', basename: 'notes.txt', isFolder: false },
	[`${DAV_PATH}/Subfolder/`]: {
		path: '/Subfolder',
		basename: 'Subfolder',
		isFolder: true,
	},
};
const PERCENT_ENTRIES: Record<string, ExpectedEntryMeta> = {
	[`${DAV_PATH}/Percent/100%25%20done.txt`]: {
		path: '/Percent/100% done.txt',
		basename: '100% done.txt',
		isFolder: false,
	},
};

const rootEntries = expectedEntriesFromXml(folderListXml, `${DAV_PATH}/`, ROOT_ENTRIES);
const emptyFolderEntries = expectedEntriesFromXml(folderListEmptyXml, `${DAV_PATH}/Subfolder/`, {});
const percentEntries = expectedEntriesFromXml(
	folderListPercentXml,
	`${DAV_PATH}/Percent/`,
	PERCENT_ENTRIES,
);

const expectedShareCreate = expectedShare(shareCreateRaw.ocs.data);
const expectedShareGet = expectedShare(shareGetRaw.ocs.data[0]);
const expectedSharesList = shareListRaw.ocs.data.map((share) => expectedShare(share));
const expectedShareUpdate = expectedShare(shareUpdateRaw.ocs.data);

const shareListIds = shareListRaw.ocs.data.map((share) => Number(share.id));
const shareOneId = shareListIds[0];
const shareTwoId = shareListIds[1];
const shareThreeId = shareListIds[2];
const failReason = String(validateFailRaw.ocs.data.reason ?? '').trim();

function expectedOutput(items: Array<{ json: unknown; pairedItem?: unknown }>) {
	return items.map((item) => ({ json: item.json, pairedItem: item.pairedItem }));
}

describe('NextcloudFiles operations through execute', () => {
	const node = new NextcloudFiles();

	it('file upload PUTs the binary bytes and uses metadata or extension for Content-Type', async () => {
		const zeroBytes = Buffer.from('upload zero bytes\n');
		const oneBytes = Buffer.from('upload one bytes!\n');
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'file',
						operation: 'upload',
						path: locator('/Upload Target'),
						binaryPropertyName: 'data',
						fileName: 'uploaded-zero.txt',
					},
					binary: {
						data: {
							data: zeroBytes.toString('base64'),
							fileName: 'ignored-name.md',
							mimeType: 'text/markdown',
						},
					},
				},
				{
					params: {
						resource: 'file',
						operation: 'upload',
						path: locator('/Upload Target/photo.png'),
						binaryPropertyName: 'file',
					},
					binary: {
						file: {
							data: oneBytes.toString('base64'),
							fileName: 'photo.png',
						},
					},
				},
			],
			replies: [fileUploadReply, fileUploadReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'PUT',
			url: `${FILES_ROOT}/Upload%20Target/uploaded-zero.txt`,
			headers: { 'Content-Type': 'text/markdown' },
			body: zeroBytes,
		});
		expectRequest(requests[1], {
			method: 'PUT',
			url: `${FILES_ROOT}/Upload%20Target/photo.png`,
			headers: { 'Content-Type': 'image/png' },
			body: oneBytes,
		});
		expect(expectedOutput(output[0])).toEqual([
			{
				json: {
					path: '/Upload Target/uploaded-zero.txt',
					fileName: 'uploaded-zero.txt',
					uploaded: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: { path: '/Upload Target/photo.png', fileName: 'photo.png', uploaded: true },
				pairedItem: { item: 1 },
			},
		]);
	});

	it('file download GETs binary with arraybuffer and prepares each output property', async () => {
		const { output, requests, binaryCalls } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'file',
						operation: 'download',
						path: locator('/report.pdf'),
						binaryPropertyName: 'data',
					},
				},
				{
					params: {
						resource: 'file',
						operation: 'download',
						path: locator('/notes.txt'),
						binaryPropertyName: 'document',
					},
				},
			],
			replies: [fileDownloadBytes, fileDownloadBytes],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${FILES_ROOT}/report.pdf`,
			encoding: 'arraybuffer',
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: `${FILES_ROOT}/notes.txt`,
			encoding: 'arraybuffer',
		});
		expect(binaryCalls).toEqual([
			{ fileName: 'report.pdf', mimeType: 'application/pdf', buffer: fileDownloadBytes },
			{ fileName: 'notes.txt', mimeType: 'text/plain', buffer: fileDownloadBytes },
		]);
		expect(expectedOutput(output[0])).toEqual([
			{
				json: { path: '/report.pdf', fileName: 'report.pdf', downloaded: true },
				pairedItem: { item: 0 },
			},
			{
				json: { path: '/notes.txt', fileName: 'notes.txt', downloaded: true },
				pairedItem: { item: 1 },
			},
		]);
		expect(output[0][0].binary?.data).toEqual({
			data: fileDownloadBytes.toString('base64'),
			fileName: 'report.pdf',
			mimeType: 'application/pdf',
			fileSize: String(fileDownloadBytes.length),
			bytes: fileDownloadBytes.length,
		});
		expect(output[0][1].binary?.document).toMatchObject({
			data: fileDownloadBytes.toString('base64'),
			fileName: 'notes.txt',
			mimeType: 'text/plain',
		});
	});

	it('file delete sends DELETE per item and returns the path', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{ params: { resource: 'file', operation: 'delete', path: locator('/report.pdf') } },
				{ params: { resource: 'file', operation: 'delete', path: locator('/notes.txt') } },
			],
			replies: [fileDeleteReply, fileDeleteReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], { method: 'DELETE', url: `${FILES_ROOT}/report.pdf` });
		expectRequest(requests[1], { method: 'DELETE', url: `${FILES_ROOT}/notes.txt` });
		expect(output[0]).toEqual([
			{ json: { path: '/report.pdf', deleted: true }, pairedItem: { item: 0 } },
			{ json: { path: '/notes.txt', deleted: true }, pairedItem: { item: 1 } },
		]);
	});

	it('file copy COPYs with an encoded absolute Destination and per-item Overwrite', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'file',
						operation: 'copy',
						path: locator('/report.pdf'),
						destinationPath: '/Archive/Copied Report.pdf',
						overwrite: true,
					},
				},
				{
					params: {
						resource: 'file',
						operation: 'copy',
						path: locator('/notes.txt'),
						destinationPath: '/Archive/Copied Notes.txt',
						overwrite: false,
					},
				},
			],
			replies: [fileCopyReply, fileCopyReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'COPY',
			url: `${FILES_ROOT}/report.pdf`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Copied%20Report.pdf`,
				Overwrite: 'T',
			},
		});
		expectRequest(requests[1], {
			method: 'COPY',
			url: `${FILES_ROOT}/notes.txt`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Copied%20Notes.txt`,
				Overwrite: 'F',
			},
		});
		expect(output[0]).toEqual([
			{
				json: {
					path: '/report.pdf',
					destinationPath: '/Archive/Copied Report.pdf',
					copied: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					path: '/notes.txt',
					destinationPath: '/Archive/Copied Notes.txt',
					copied: true,
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('file move MOVEs with an encoded absolute Destination and per-item Overwrite', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'file',
						operation: 'move',
						path: locator('/report.pdf'),
						destinationPath: '/Archive/Moved Report.pdf',
						overwrite: false,
					},
				},
				{
					params: {
						resource: 'file',
						operation: 'move',
						path: locator('/notes.txt'),
						destinationPath: '/Archive/Moved Notes.txt',
						overwrite: true,
					},
				},
			],
			replies: [fileMoveReply, fileMoveReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'MOVE',
			url: `${FILES_ROOT}/report.pdf`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Moved%20Report.pdf`,
				Overwrite: 'F',
			},
		});
		expectRequest(requests[1], {
			method: 'MOVE',
			url: `${FILES_ROOT}/notes.txt`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Moved%20Notes.txt`,
				Overwrite: 'T',
			},
		});
		expect(output[0]).toEqual([
			{
				json: {
					path: '/report.pdf',
					destinationPath: '/Archive/Moved Report.pdf',
					moved: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					path: '/notes.txt',
					destinationPath: '/Archive/Moved Notes.txt',
					moved: true,
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('folder create sends MKCOL per path and returns created', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'create',
						path: locator('/Created Folder Zero'),
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'create',
						path: locator('/Created Folder One'),
					},
				},
			],
			replies: [folderCreateReply, folderCreateReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'MKCOL',
			url: `${FILES_ROOT}/Created%20Folder%20Zero`,
		});
		expectRequest(requests[1], {
			method: 'MKCOL',
			url: `${FILES_ROOT}/Created%20Folder%20One`,
		});
		expect(output[0]).toEqual([
			{ json: { path: '/Created Folder Zero', created: true }, pairedItem: { item: 0 } },
			{ json: { path: '/Created Folder One', created: true }, pairedItem: { item: 1 } },
		]);
	});

	it('folder delete sends DELETE per item and returns the path', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'delete',
						path: locator('/Deleted Folder Zero'),
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'delete',
						path: locator('/Deleted Folder One'),
					},
				},
			],
			replies: [folderDeleteReply, folderDeleteReply],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'DELETE',
			url: `${FILES_ROOT}/Deleted%20Folder%20Zero`,
		});
		expectRequest(requests[1], {
			method: 'DELETE',
			url: `${FILES_ROOT}/Deleted%20Folder%20One`,
		});
		expect(output[0]).toEqual([
			{ json: { path: '/Deleted Folder Zero', deleted: true }, pairedItem: { item: 0 } },
			{ json: { path: '/Deleted Folder One', deleted: true }, pairedItem: { item: 1 } },
		]);
	});

	it('folder list PROPFINDs each path, slices per limit and reports an empty folder', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: true,
						limit: 1,
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'list',
						path: locator('/'),
						returnAll: false,
						limit: 2,
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'list',
						path: locator('/Subfolder'),
						returnAll: false,
						limit: 10,
					},
				},
			],
			replies: [folderListXml, folderListXml, folderListEmptyXml],
		});

		expect(emptyFolderEntries).toEqual([]);
		expect(requests).toHaveLength(3);
		expectRequest(requests[0], {
			method: 'PROPFIND',
			url: FILES_ROOT,
			headers: PROPFIND_HEADERS,
			body: PROPFIND_BODY,
		});
		expectRequest(requests[1], {
			method: 'PROPFIND',
			url: FILES_ROOT,
			headers: PROPFIND_HEADERS,
			body: PROPFIND_BODY,
		});
		expectRequest(requests[2], {
			method: 'PROPFIND',
			url: `${FILES_ROOT}/Subfolder`,
			headers: PROPFIND_HEADERS,
			body: PROPFIND_BODY,
		});
		expect(output[0]).toEqual([
			...rootEntries.map((entry) => ({ json: entry, pairedItem: { item: 0 } })),
			...rootEntries.slice(0, 2).map((entry) => ({ json: entry, pairedItem: { item: 1 } })),
			{ json: { path: '/Subfolder', empty: true }, pairedItem: { item: 2 } },
		]);
	});

	it('folder copy and move send COPY/MOVE with the Destination and Overwrite headers', async () => {
		const copy = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'copy',
						path: locator('/Subfolder'),
						destinationPath: '/Archive/Copied Folder Zero',
						overwrite: true,
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'copy',
						path: locator('/Percent'),
						destinationPath: '/Archive/Copied Folder One',
						overwrite: false,
					},
				},
			],
			replies: [folderCopyReply, folderCopyReply],
		});
		const move = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'move',
						path: locator('/Subfolder'),
						destinationPath: '/Archive/Moved Folder Zero',
						overwrite: false,
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'move',
						path: locator('/Percent'),
						destinationPath: '/Archive/Moved Folder One',
						overwrite: true,
					},
				},
			],
			replies: [folderMoveReply, folderMoveReply],
		});

		expect(copy.requests).toHaveLength(2);
		expectRequest(copy.requests[0], {
			method: 'COPY',
			url: `${FILES_ROOT}/Subfolder`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Copied%20Folder%20Zero`,
				Overwrite: 'T',
			},
		});
		expectRequest(copy.requests[1], {
			method: 'COPY',
			url: `${FILES_ROOT}/Percent`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Copied%20Folder%20One`,
				Overwrite: 'F',
			},
		});
		expect(copy.output[0]).toEqual([
			{
				json: {
					path: '/Subfolder',
					destinationPath: '/Archive/Copied Folder Zero',
					copied: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					path: '/Percent',
					destinationPath: '/Archive/Copied Folder One',
					copied: true,
				},
				pairedItem: { item: 1 },
			},
		]);

		expect(move.requests).toHaveLength(2);
		expectRequest(move.requests[0], {
			method: 'MOVE',
			url: `${FILES_ROOT}/Subfolder`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Moved%20Folder%20Zero`,
				Overwrite: 'F',
			},
		});
		expectRequest(move.requests[1], {
			method: 'MOVE',
			url: `${FILES_ROOT}/Percent`,
			headers: {
				Destination: `${FILES_ROOT}/Archive/Moved%20Folder%20One`,
				Overwrite: 'T',
			},
		});
		expect(move.output[0]).toEqual([
			{
				json: {
					path: '/Subfolder',
					destinationPath: '/Archive/Moved Folder Zero',
					moved: true,
				},
				pairedItem: { item: 0 },
			},
			{
				json: {
					path: '/Percent',
					destinationPath: '/Archive/Moved Folder One',
					moved: true,
				},
				pairedItem: { item: 1 },
			},
		]);
	});

	it('share create validates a password then posts only the selected form fields', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'share',
						operation: 'create',
						path: locator('/report.pdf'),
						shareType: 3,
						permissions: ['read', 'update', 'create', 'delete', 'share'],
						password: 'Very-Long-Valid-Password-123!@#',
						expireDate: '2026-12-31',
						publicUpload: true,
						note: 'Shared note',
					},
				},
				{
					params: {
						resource: 'share',
						operation: 'create',
						path: locator('/Subfolder'),
						shareType: 0,
						shareWith: 'bob',
						permissions: ['read', 'update'],
					},
				},
			],
			replies: [validatePassRaw, shareCreateRaw, shareCreateRaw],
		});

		expect(requests).toHaveLength(3);
		expectRequest(requests[0], {
			method: 'POST',
			url: POLICY_VALIDATE,
			headers: POLICY_HEADERS,
			body: { password: 'Very-Long-Valid-Password-123!@#', context: 'sharing' },
			json: true,
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: `${OCS_SHARES}?format=json`,
			headers: OCS_FORM_HEADERS,
			skipBodyCheck: true,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectFormBody(requests[1], {
			path: '/report.pdf',
			shareType: '3',
			permissions: '5',
			password: 'Very-Long-Valid-Password-123!@#',
			expireDate: '2026-12-31',
			publicUpload: 'true',
			note: 'Shared note',
		});
		expectRequest(requests[2], {
			method: 'POST',
			url: `${OCS_SHARES}?format=json`,
			headers: OCS_FORM_HEADERS,
			skipBodyCheck: true,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectFormBody(requests[2], {
			path: '/Subfolder',
			shareType: '0',
			permissions: '3',
			shareWith: 'bob',
		});
		expect(output[0]).toEqual([
			{ json: expectedShareCreate, pairedItem: { item: 0 } },
			{ json: expectedShareCreate, pairedItem: { item: 1 } },
		]);
	});

	it('share create stops before creating when the password policy rejects each item', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'share',
						operation: 'create',
						path: locator('/report.pdf'),
						shareType: 3,
						permissions: ['read'],
						password: 'short0',
					},
				},
				{
					params: {
						resource: 'share',
						operation: 'create',
						path: locator('/notes.txt'),
						shareType: 3,
						permissions: ['read'],
						password: 'short1',
					},
				},
			],
			replies: [validateFailRaw, validateFailRaw],
			continueOnFail: true,
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'POST',
			url: POLICY_VALIDATE,
			headers: POLICY_HEADERS,
			body: { password: 'short0', context: 'sharing' },
			json: true,
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: POLICY_VALIDATE,
			headers: POLICY_HEADERS,
			body: { password: 'short1', context: 'sharing' },
			json: true,
		});
		expect(output[0]).toEqual([
			{ json: { error: failReason }, pairedItem: { item: 0 } },
			{ json: { error: failReason }, pairedItem: { item: 1 } },
		]);
	});

	it('share get many sends the path filter and slices per item limit', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'share',
						operation: 'getAll',
						filterPath: '',
						returnAll: true,
						limit: 1,
					},
				},
				{
					params: {
						resource: 'share',
						operation: 'getAll',
						filterPath: '/report.pdf',
						returnAll: false,
						limit: 2,
					},
				},
				{
					params: {
						resource: 'share',
						operation: 'getAll',
						filterPath: '',
						returnAll: false,
						limit: 1,
					},
				},
			],
			replies: [shareListRaw, shareListRaw, shareListRaw],
		});

		expect(requests).toHaveLength(3);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${OCS_SHARES}?format=json`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectRequest(requests[1], {
			method: 'GET',
			url: `${OCS_SHARES}?format=json&path=%2Freport.pdf`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectRequest(requests[2], {
			method: 'GET',
			url: `${OCS_SHARES}?format=json`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expect(output[0]).toEqual([
			...expectedSharesList.map((share) => ({ json: share, pairedItem: { item: 0 } })),
			...expectedSharesList.slice(0, 2).map((share) => ({ json: share, pairedItem: { item: 1 } })),
			{ json: expectedSharesList[0], pairedItem: { item: 2 } },
		]);
	});

	it('share update GETs each share, validates a selected password and PUTs only selected fields', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'share',
						operation: 'update',
						shareId: String(shareOneId),
						updateFields: {
							permissions: ['read', 'create'],
							password: 'Very-Long-Valid-Password-123!@#',
							publicUpload: true,
						},
					},
				},
				{
					params: {
						resource: 'share',
						operation: 'update',
						shareId: String(shareTwoId),
						updateFields: {
							expireDate: '',
							publicUpload: false,
						},
					},
				},
				{
					params: {
						resource: 'share',
						operation: 'update',
						shareId: String(shareThreeId),
						updateFields: { expireDate: '2027-01-31' },
					},
				},
			],
			replies: [
				shareGetRaw,
				validatePassRaw,
				shareUpdateRaw,
				shareGetRaw,
				shareUpdateRaw,
				shareGetRaw,
				shareUpdateRaw,
			],
		});

		expect(requests).toHaveLength(7);
		expectRequest(requests[0], {
			method: 'GET',
			url: `${OCS_SHARES}/${shareOneId}?format=json`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectRequest(requests[1], {
			method: 'POST',
			url: POLICY_VALIDATE,
			headers: POLICY_HEADERS,
			body: { password: 'Very-Long-Valid-Password-123!@#', context: 'sharing' },
			json: true,
		});
		expectRequest(requests[2], {
			method: 'PUT',
			url: `${OCS_SHARES}/${shareOneId}?format=json`,
			headers: OCS_FORM_HEADERS,
			skipBodyCheck: true,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectFormBody(requests[2], {
			permissions: '5',
			password: 'Very-Long-Valid-Password-123!@#',
			publicUpload: 'true',
		});
		expectRequest(requests[3], {
			method: 'GET',
			url: `${OCS_SHARES}/${shareTwoId}?format=json`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectRequest(requests[4], {
			method: 'PUT',
			url: `${OCS_SHARES}/${shareTwoId}?format=json`,
			headers: OCS_FORM_HEADERS,
			skipBodyCheck: true,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectFormBody(requests[4], {
			expireDate: '',
			publicUpload: 'false',
		});
		expectRequest(requests[5], {
			method: 'GET',
			url: `${OCS_SHARES}/${shareThreeId}?format=json`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectRequest(requests[6], {
			method: 'PUT',
			url: `${OCS_SHARES}/${shareThreeId}?format=json`,
			headers: OCS_FORM_HEADERS,
			skipBodyCheck: true,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectFormBody(requests[6], { expireDate: '2027-01-31' });
		expect(expectedShareGet).toMatchObject({ path: '/report.pdf', shareType: 0 });
		expect(output[0]).toEqual([
			{ json: expectedShareUpdate, pairedItem: { item: 0 } },
			{ json: expectedShareUpdate, pairedItem: { item: 1 } },
			{ json: expectedShareUpdate, pairedItem: { item: 2 } },
		]);
	});

	it('share delete sends DELETE per share id and returns numeric ids', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'share',
						operation: 'delete',
						shareId: String(shareOneId),
					},
				},
				{
					params: {
						resource: 'share',
						operation: 'delete',
						shareId: String(shareTwoId),
					},
				},
			],
			replies: [shareDeleteRaw, shareDeleteRaw],
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'DELETE',
			url: `${OCS_SHARES}/${shareOneId}?format=json`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expectRequest(requests[1], {
			method: 'DELETE',
			url: `${OCS_SHARES}/${shareTwoId}?format=json`,
			headers: OCS_JSON_HEADERS,
			json: true,
			ignoreHttpStatusErrors: true,
		});
		expect(new Set(shareListIds).size).toBe(3);
		expect(output[0]).toEqual([
			{ json: { shareId: shareOneId, deleted: true }, pairedItem: { item: 0 } },
			{ json: { shareId: shareTwoId, deleted: true }, pairedItem: { item: 1 } },
		]);
	});

	// TODO(#119): unskip when #119 is fixed — a % in a file name throws URIError in the href decoder.
	it.skip('folder list decodes a percent in a file name exactly once (#119)', async () => {
		const { output } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'folder',
						operation: 'list',
						path: locator('/Percent'),
						returnAll: true,
					},
				},
				{
					params: {
						resource: 'folder',
						operation: 'list',
						path: locator('/Percent'),
						returnAll: false,
						limit: 5,
					},
				},
			],
			replies: [folderListPercentXml, folderListPercentXml],
		});

		expect(output[0]).toEqual([
			...percentEntries.map((entry) => ({ json: entry, pairedItem: { item: 0 } })),
			...percentEntries.map((entry) => ({ json: entry, pairedItem: { item: 1 } })),
		]);
	});
});

describe('NextcloudFiles picker through listSearch', () => {
	it('getFolders recurses the root and returns only files for a file scope', async () => {
		const { result, requests } = await runListSearch(getFolders, {
			replies: [folderListXml, folderListEmptyXml],
			currentParams: { resource: 'file', operation: 'download' },
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'PROPFIND',
			url: FILES_ROOT,
			headers: PROPFIND_HEADERS,
			body: PROPFIND_BODY,
		});
		expectRequest(requests[1], {
			method: 'PROPFIND',
			url: `${FILES_ROOT}/Subfolder`,
			headers: PROPFIND_HEADERS,
			body: PROPFIND_BODY,
		});
		expect(result).toEqual({
			results: [
				{ name: '📄 notes.txt', value: '/notes.txt' },
				{ name: '📄 report.pdf', value: '/report.pdf' },
			],
		});
	});

	it('getFolders returns only folders for a folder scope', async () => {
		const { result, requests } = await runListSearch(getFolders, {
			replies: [folderListXml, folderListEmptyXml],
			currentParams: { resource: 'folder', operation: 'create' },
		});

		expect(requests).toHaveLength(2);
		expectRequest(requests[0], {
			method: 'PROPFIND',
			url: FILES_ROOT,
			headers: PROPFIND_HEADERS,
			body: PROPFIND_BODY,
		});
		expectRequest(requests[1], {
			method: 'PROPFIND',
			url: `${FILES_ROOT}/Subfolder`,
			headers: PROPFIND_HEADERS,
			body: PROPFIND_BODY,
		});
		expect(result).toEqual({
			results: [{ name: '📁 Subfolder', value: '/Subfolder' }],
		});
	});
});

function httpError(statusCode: number) {
	return Object.assign(new Error(`Request failed with status code ${statusCode}`), { statusCode });
}

// OCS calls ignore the HTTP status, so a refusal arrives as a normal reply with a failed envelope.
const ocsRefusal = {
	ocs: { meta: { status: 'failure', statuscode: 403, message: 'Refused by server' }, data: [] },
};

const transferParams = {
	path: locator('/report.pdf'),
	destinationPath: '/Archive/report.pdf',
	overwrite: false,
};

const refusedOperations: Array<{
	name: string;
	params: Record<string, unknown>;
	replies: unknown[];
}> = [
	{
		name: 'file upload',
		params: {
			resource: 'file',
			operation: 'upload',
			path: locator('/report.pdf'),
			binaryPropertyName: 'data',
		},
		replies: [httpError(403)],
	},
	{
		name: 'file download',
		params: {
			resource: 'file',
			operation: 'download',
			path: locator('/report.pdf'),
			binaryPropertyName: 'data',
		},
		replies: [httpError(403)],
	},
	{
		name: 'file delete',
		params: { resource: 'file', operation: 'delete', path: locator('/report.pdf') },
		replies: [httpError(403)],
	},
	...['file', 'folder'].flatMap((resource) =>
		['copy', 'move'].map((operation) => ({
			name: `${resource} ${operation}`,
			params: { resource, operation, ...transferParams },
			replies: [httpError(403)],
		})),
	),
	...['create', 'delete'].map((operation) => ({
		name: `folder ${operation}`,
		params: { resource: 'folder', operation, path: locator('/Subfolder') },
		replies: [httpError(403)],
	})),
	{
		name: 'folder list',
		params: { resource: 'folder', operation: 'list', path: locator('/'), returnAll: true },
		replies: [httpError(403)],
	},
	{
		name: 'share create',
		params: {
			resource: 'share',
			operation: 'create',
			path: locator('/report.pdf'),
			shareType: 0,
			shareWith: 'bob',
			permissions: ['read'],
		},
		replies: [ocsRefusal],
	},
	{
		name: 'share get many',
		params: { resource: 'share', operation: 'getAll', returnAll: true },
		replies: [ocsRefusal],
	},
	{
		name: 'share update (read refused)',
		params: {
			resource: 'share',
			operation: 'update',
			shareId: '1',
			updateFields: { expireDate: '2027-01-31' },
		},
		replies: [ocsRefusal],
	},
	{
		name: 'share update (write refused)',
		params: {
			resource: 'share',
			operation: 'update',
			shareId: '1',
			updateFields: { expireDate: '2027-01-31' },
		},
		replies: [shareGetRaw, ocsRefusal],
	},
	{
		name: 'share delete',
		params: { resource: 'share', operation: 'delete', shareId: '1' },
		replies: [ocsRefusal],
	},
];

const uploadBinary = { data: { data: 'eA==', fileName: 'report.pdf' } };

describe('NextcloudFiles refused and invalid operations through execute', () => {
	const node = new NextcloudFiles();

	it.each(refusedOperations)('$name fails instead of reporting success', async (refused) => {
		const items = [{ params: refused.params, binary: uploadBinary }];

		await expect(runExecute(node, { items, replies: refused.replies })).rejects.toMatchObject({
			name: 'NodeApiError',
			httpCode: '403',
		});

		const { output } = await runExecute(node, {
			items,
			replies: refused.replies,
			continueOnFail: true,
		});
		const message =
			refused.replies[0] instanceof Error ? 'Files API request failed: 403' : 'Refused by server';
		expect(output[0]).toEqual([
			{
				json: { error: message, details: { statusCode: 403 } },
				pairedItem: { item: 0 },
			},
		]);
	});

	it('share update does not send a password the policy rejects', async () => {
		const { output } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'share',
						operation: 'update',
						shareId: '1',
						updateFields: { password: 'short' },
					},
				},
			],
			replies: [shareGetRaw, validateFailRaw],
			continueOnFail: true,
		});

		expect(output[0]).toEqual([{ json: { error: failReason }, pairedItem: { item: 0 } }]);
	});

	it.each(
		['delete', 'update'].flatMap((operation) =>
			['', 'abc', '0'].map((shareId) => ({ operation, shareId })),
		),
	)('share $operation sends nothing for share id "$shareId"', async ({ operation, shareId }) => {
		const { output, requests } = await runExecute(node, {
			items: [{ params: { resource: 'share', operation, shareId } }],
			replies: [],
			continueOnFail: true,
		});

		expect(requests).toHaveLength(0);
		expect(output[0][0].json.error).toContain('Share ID');
	});

	it('encodes URL-significant characters in the path and the Destination', async () => {
		const name = '/a #1?&100%.txt';
		const encoded = `${FILES_ROOT}/a%20%231%3F%26100%25.txt`;
		const { requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'file',
						operation: 'move',
						path: locator(name),
						destinationPath: `/Archive${name}`,
						overwrite: false,
					},
				},
			],
			replies: [fileMoveReply],
		});

		expect(requests[0].url).toBe(encoded);
		expect(requests[0].headers?.Destination).toBe(`${FILES_ROOT}/Archive/a%20%231%3F%26100%25.txt`);
	});

	it('share get many reports an empty list and normalizes the path filter', async () => {
		const { output, requests } = await runExecute(node, {
			items: [
				{
					params: {
						resource: 'share',
						operation: 'getAll',
						filterPath: 'report.pdf/',
						returnAll: true,
					},
				},
			],
			replies: [{ ocs: { meta: { status: 'ok', statuscode: 200 }, data: [] } }],
		});

		expect(requests[0].url).toBe(`${OCS_SHARES}?format=json&path=%2Freport.pdf`);
		expect(output[0]).toEqual([{ json: { empty: true }, pairedItem: { item: 0 } }]);
	});
});

describe('NextcloudFiles picker filter, paging and failure', () => {
	const scope = { resource: 'file', operation: 'download' };

	it('getFolders applies the search filter', async () => {
		const { result } = await runListSearch(
			function () {
				return getFolders.call(this, 'notes');
			},
			{ replies: [folderListXml, folderListEmptyXml], currentParams: scope },
		);

		expect(result.results).toEqual([{ name: '📄 notes.txt', value: '/notes.txt' }]);
	});

	it('getFolders serves the second page from the first listing', async () => {
		const responses = Array.from({ length: 60 }, (_, index) => {
			const file = `page-${String(index).padStart(2, '0')}.txt`;
			return `<d:response><d:href>${DAV_PATH}/${file}</d:href><d:propstat><d:prop><d:resourcetype/></d:prop></d:propstat></d:response>`;
		});
		const listing = `<d:multistatus xmlns:d="DAV:">${responses.join('')}</d:multistatus>`;
		const first = await runListSearch(
			function () {
				return getFolders.call(this, 'page-');
			},
			{ replies: [listing], currentParams: scope },
		);
		const second = await runListSearch(
			function () {
				return getFolders.call(this, 'page-', String(first.result.paginationToken));
			},
			{ replies: [], currentParams: scope },
		);

		expect(first.result.results).toHaveLength(50);
		expect(second.result.results).toHaveLength(10);
		expect(second.result.results[0].value).toBe('/page-50.txt');
	});

	it('getFolders rejects when the listing is refused', async () => {
		await expect(
			runListSearch(getFolders, { replies: [httpError(403)], currentParams: scope }),
		).rejects.toMatchObject({ name: 'NodeApiError' });
	});
});
