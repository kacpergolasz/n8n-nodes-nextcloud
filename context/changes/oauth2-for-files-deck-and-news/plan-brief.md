# OAuth2 for Files, Deck and News — Plan Brief

> Full plan: `context/changes/oauth2-for-files-deck-and-news/plan.md`

## What & Why

The shared Nextcloud OAuth2 credential works on every suite action node, not only Calendar: Files, Deck and News get the same Authentication → Basic Auth / OAuth2 selector. This removes the Basic-only lock-in for the apps most people use.

## Starting Point

S-02 added `nextcloudOAuth2Api` and shared helpers (`getNextcloudCredentials`, `toScrubSecretsInput`), proven on Calendar. Files, Deck and News still hard-code `nextcloudApi` in `getCredentials`, request helpers and the node `credentials` list.

## Desired End State

Each of the three nodes accepts either credential (default Basic, so saved workflows are unchanged), routes requests by the active credential, scrubs tokens from errors, and its pickers work under OAuth2. A live Docker run proves Bearer works on the real Files, Deck and News endpoints.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Shared helper vs per-app adapter | Reuse `getNextcloudCredentials`; per-app `getCredentials` delegates | The shared helper already does everything; no new abstraction (S3) | Research |
| Triggers | Stay Basic-only; follow-up issue | The issue names the action nodes; widening is out of slice (S2) | Plan |
| Order | Files → Deck → News → live verification | Smallest risk first; Deck's client needs a structural change | Plan |
| Live proof | Extend the Docker e2e harness | Automated check beats a manual one (Q2) | Plan |
| Default auth | `basicAuth` | Existing workflows and triggers keep working | Research |

## Scope

**In scope:** selector, dual credentials, credential-name routing, scrubbing, pickers, unit tests, e2e extension, docs.

**Out of scope:** triggers, Talk, Calendar changes, new credential or scopes, generic request engine.

## Architecture / Approach

Each app's `getCredentials` delegates to the shared resolver, which maps the node's `authentication` parameter to `nextcloudApi` / `nextcloudOAuth2Api`. Request helpers pass the resolved name to `httpRequestWithAuthentication`; `DeckClient` stores it at construction. Error boundaries use `toScrubSecretsInput`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Files | Selector, routing, scrubbing, `getFolders` under OAuth2, early Bearer probe on Deck/News REST | Files helpers are shared with the Files Trigger |
| 2. Deck | Same, including `DeckClient` | Client reads credentials itself |
| 3. News | Same | News Trigger shares helpers |
| 4. Live verification + docs | E2E per app, leak check, README/roadmap | Deck/News install and Bearer on their REST paths |

**Prerequisites:** S-02 (#39) merged; Docker for the e2e run.
**Estimated effort:** ~3-4 sessions across 4 phases

## Open Risks & Assumptions

- Bearer on the Deck and News REST endpoints is expected but unverified; the Phase 1 probe settles it before Deck/News are wired.
- The agent session has no Docker access: e2e runs through the `e2e`-labelled PR workflow.
- Installing Deck/News into the e2e Nextcloud needs the app store; fallback is a documented manual smoke.

## Success Criteria (Summary)

- Files, Deck and News run all operations and pickers under OAuth2, Basic unchanged.
- No token or client secret in outputs or errors.
- Build, lint, unit and e2e checks pass.
