import type { FilesClient } from '../files.client';
import {
	listFolder,
	parseDirectoryListingFromMultistatus,
} from '../repositories/FilesFolder.repository';

const DIRECTORY_MULTISTATUS_XML = `<?xml version="1.0" encoding="utf-8" ?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:response>
    <d:href>/remote.php/dav/files/alice/Documents/</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>"self"</d:getetag>
        <d:resourcetype><d:collection/></d:resourcetype>
      </d:prop>
    </d:propstat>
  </d:response>
  <d:response>
    <d:href>/remote.php/dav/files/alice/Documents/report%20file.pdf</d:href>
    <d:propstat>
      <d:prop>
        <d:getcontentlength>2048</d:getcontentlength>
        <d:getcontenttype>application/pdf</d:getcontenttype>
        <d:getlastmodified>Mon, 10 May 2026 09:00:00 GMT</d:getlastmodified>
        <d:getetag>"def456"</d:getetag>
        <d:resourcetype/>
      </d:prop>
    </d:propstat>
  </d:response>
</d:multistatus>
`;

describe('parseDirectoryListingFromMultistatus', () => {
	it('skips the parent self-response and normalizes children', () => {
		expect(
			parseDirectoryListingFromMultistatus(DIRECTORY_MULTISTATUS_XML, 'alice', '/Documents'),
		).toEqual([
			{
				href: '/remote.php/dav/files/alice/Documents/report%20file.pdf',
				basename: 'report file.pdf',
				path: '/Documents/report file.pdf',
				isFolder: false,
				size: 2048,
				lastModified: 'Mon, 10 May 2026 09:00:00 GMT',
				contentType: 'application/pdf',
				etag: '"def456"',
			},
		]);
	});
});

describe('listFolder', () => {
	it('passes through client failures', async () => {
		const client = {
			baseUrl: 'https://cloud.example.com',
			username: 'alice',
			propfind: vi.fn(async () => ({
				success: false as const,
				error: new Error('boom'),
			})),
		};

		const result = await listFolder(client as unknown as FilesClient, { directoryPath: '/' });
		expect(result).toEqual({ success: false, error: expect.any(Error) });
	});
});
