# OAuth2 for Files Trigger and News Trigger — Plan Brief

> Full plan: `context/changes/oauth2-for-files-trigger-and-news-trigger/plan.md`

## What & Why

The Files and News triggers get the same **Authentication → Basic Auth / OAuth2** selector as the action nodes (#87). Today an OAuth2 user still needs an app password just for the triggers, and n8n's UX guidelines ask for OAuth where it is available.

## Starting Point

Both triggers declare only Basic Auth, but their requests already go through helpers that handle either credential. The shared helper reads `authentication` with the execute-context argument order, so in polling and picker contexts a missing value becomes `0` and lands on Basic Auth by accident.

## Desired End State

Either trigger works with the Nextcloud OAuth2 API credential: pickers, test step and activated polling. Saved workflows stay on Basic Auth. Tokens never show up in outputs or errors.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Design pattern | none | The shared credential resolver already covers both modes |
| Complexity | LOW | Two node descriptions, one shared reader, tests and docs; no data model or new credential |
| Default auth | `basicAuth` | Saved workflows keep working (profile A8) |
| Parameter reader | One context-aware function, also used by Calendar's second copy of the call | One rule in one place (profile A3) |
| Live proof | Activated polling triggers in the Docker e2e suite | Critical path through a real bootstrap (profile Q2, Q3) |
| Phases | One | One small, user-visible slice (profile S1) |

## Scope

**In scope:** selector and gated credentials on both triggers, the parameter-reader fix, poll error scrubbing, unit and e2e tests, README / changelog / roadmap.

**Out of scope:** poll behaviour changes, a shared selector constant, Talk and webhook triggers, release.

## Architecture / Approach

`trigger poll / picker → readAuthenticationMode → getNextcloudCredentials → FilesClient / NewsClient → httpRequestWithAuthentication(credential name)`. Only the first step and the node descriptions change.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. OAuth2 on both polling triggers | Selector, reader fix, tests, docs | Live polling tests wait on n8n's one-minute minimum interval |

**Prerequisites:** none. Docker is only available in CI, so e2e runs through the `e2e`-labelled PR.
**Estimated effort:** one session.

## Open Risks & Assumptions

- Token refresh during long-running polling is n8n's own behaviour and is not tested live (Nextcloud tokens expire after an hour). If refresh fails after activation, the Files Trigger stays silent and the News Trigger emits one `pollError` item, as they do for any listing failure today.

## Success Criteria (Summary)

- Both triggers fire under OAuth2 in a real n8n + Nextcloud.
- Basic Auth workflows behave as before.
- Lint, build, unit and e2e checks pass.
