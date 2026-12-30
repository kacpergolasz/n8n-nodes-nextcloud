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
