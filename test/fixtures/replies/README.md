# Recorded Nextcloud replies

Raw reply bodies recorded from the e2e Nextcloud (`nextcloud:35.0.4-apache`) and committed
for the operation tests' fake HTTP transport.

Each fixture starts with a small header (the request, the HTTP status, the Nextcloud version)
terminated by `# ---`; the reply body follows unchanged. JSON is stored as the raw JSON text,
XML/ICS as text, and binary replies as raw bytes after the header.

Re-record (do not hand-edit fixtures):

```bash
RECORD_REPLIES=1 npm run test:e2e -- record-replies
```

In GitHub Actions, dispatch the `E2E` workflow with `record_replies=true` and download the
`reply-fixtures` artifact into `test/fixtures/replies/`.

Note: Nextcloud Deck keeps soft-deleted boards in `GET /boards` with a non-zero `deletedAt`.
`deck/boards.list.empty.json` is the reply after deleting every active board; the node
filters those rows out and sees an empty active list.

## Testing a new app

The operation tests of Deck, News, Files and Calendar are the template (feature #120). For a
new app:

1. **Name the app.** Add it to the `app` union in `nodes/shared/test/executeHarness.ts`
   (`fixturePath`, `loadReply`) and in `record()` in `test/e2e/record-replies.e2e.test.ts`.
2. **Record its replies.** Add a block to the recorder that installs the app if `globalSetup`
   does not (`ensureApp`), sends the same requests the node sends, and saves each reply with
   `record('<app>', '<operation>', method, path, body)`. Dispatch the `E2E` workflow with
   `record_replies=true` and commit the `reply-fixtures` artifact into this folder.
3. **Write `nodes/<Node>/test/<Node>.operations.test.ts`.** Start from
   `nodes/NextcloudDeck/test/NextcloudDeck.operations.test.ts`. Each operation:
   - runs through `runExecute` with at least two input items whose parameters differ;
   - takes its replies from `loadReply`;
   - asserts every request (method, URL, headers, body), the output and `pairedItem`.

   Pickers use `runListSearch`, triggers use `runPoll`. Never `vi.mock` a project module.

4. **Known bugs.** Write the correct expectation as `it.skip('… (#<issue>)')`, with
   `// TODO(#<issue>): unskip when #<issue> is fixed — <symptom>` above it. Comment on the
   issue with the test name.
