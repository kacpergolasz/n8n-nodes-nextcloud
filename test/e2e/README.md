# End-to-end tests (live n8n + Nextcloud)

Runs the built package inside a real n8n against a real Nextcloud, both in Docker. These are
**not** part of `npm test` and not part of the default CI job.

```bash
npm run build       # the stack mounts ./dist
npm run test:e2e    # boots the stack, runs the suite, tears everything down
```

Needs Docker with the Compose plugin and free ports `15678` (n8n) and `18080` (Nextcloud),
both bound to `127.0.0.1` only. A cold run takes about a minute.

Debugging: `E2E_KEEP=1 npm run test:e2e` leaves the stack up (n8n at <http://localhost:15678>,
owner `e2e@example.com` / `E2e-Password-1`; Nextcloud at <http://localhost:18080>, `admin` /
`e2e-admin-password`). Remove it with `docker compose -f test/e2e/compose.yml down -v`.
n8n allows 5 logins a minute per email (hard-coded). The suites share the one session that
`globalSetup.ts` logs in; do not log in per suite. Rapid re-runs against a kept stack can still
get a 429.

## What is here

| File                 | Role                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| `compose.yml`        | Pinned n8n + plain `nextcloud` image (SQLite), package mounted read-only. Default credentials: throwaway only. |
| `globalSetup.ts`     | Starts the stack, installs the Deck and News apps, waits until n8n is really up and has an owner, tears down afterwards. |
| `n8n.ts`             | n8n helpers: owner, API key, create/publish workflow, call webhook, read executions.                           |
| `nextcloud.ts`       | `occ` helpers and `grantConsent`, which plays the browser for the OAuth2 consent screen.                       |
| `oauth2.ts`          | Shared OAuth2 e2e helpers: credentials + consent, node/workflow builders, secret leak checks.                   |
| `calendar-oauth2.e2e.test.ts` | Calendar under OAuth2 (plan rows 3.2-3.6 of `context/changes/shared-oauth2-credential`).                 |
| `files-oauth2.e2e.test.ts` | Files under OAuth2 and Basic Auth, including the revoked-token failure leak check.                         |
| `deck-oauth2.e2e.test.ts` | Deck under OAuth2 and Basic Auth.                                                                             |
| `news-oauth2.e2e.test.ts` | News under OAuth2 and Basic Auth.                                                                             |
| `files-trigger-oauth2.e2e.test.ts` | Nextcloud Files Trigger under OAuth2: activated polling and getFolders picker.                        |
| `news-trigger-oauth2.e2e.test.ts` | Nextcloud News Trigger under OAuth2: activated polling and folder/feed pickers.                        |
| `suiteBearerProbe.e2e.test.ts` | Deck and News REST bases accept an OAuth2 Bearer token.                                                |
| `action-responses.e2e.test.ts` | Records what News, Files and Deck body-discarding writes answer on success (`[]`, `null`, card list, objects, OCS `data: []`), checks them with `parseEmpty`, and runs the actions plus Deck Card → Move through the nodes. |

Live OAuth2 app suites follow the `{app}-oauth2.e2e.test.ts` naming convention.

## CI

The `e2e` GitHub workflow (`.github/workflows/e2e.yml`) runs this suite on pull requests labelled `e2e` (and weekly). The first boot installs the Deck and News apps into Nextcloud with `occ`, which needs the app store to be reachable; if it is not, keep the Files e2e coverage and use the local `test/n8n-cli/` smoke workflows for Deck and News.

## Things worth knowing

- n8n answers **every** route with `200 n8n is starting up. Please wait` while booting, and
  owner setup done in that window yields an owner that cannot log in. `ensureOwner` therefore
  only accepts JSON replies and checks a cookieless login.
- Publishing a workflow registers its webhook asynchronously: `callWebhook` retries on 404.
- Nextcloud rejects the login form POST without `Origin` / `Referer`.
- The REST API redacts OAuth tokens; the leak check reads them with
  `n8n export:credentials --decrypted` inside the container.
- n8n reaches Nextcloud as `http://nextcloud` (compose network); the test runner reaches it as
  `http://localhost:18080`. Only the consent step needs the latter.
- Nextcloud seeds a welcome event in the default calendar, so "Get Many" returns more than
  the event the test created.
- Polling trigger tests activate a workflow polling every minute: activation seeds state
  immediately, then the change made afterwards fires on the next tick. The e2e stack disables
  durable poll cursors (`N8N_POLLER_DURABLE_CURSORS_ENABLED=false`) so the activation seed
  persists in workflow static data; durable cursor staging does not commit the activation poll.
