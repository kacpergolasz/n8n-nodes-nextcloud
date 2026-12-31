# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- OAuth2 support on the **Files**, **Deck** and **News** action nodes and the **Nextcloud Files Trigger** and **Nextcloud News Trigger**: the same **Authentication** selector as Calendar (default **Basic Auth**), credential-aware request routing, pickers, and OAuth2 error scrubbing.
- Live Docker e2e coverage for Files, Deck and News: one representative operation per app under OAuth2, Basic Auth regression, and token/client-secret leak checks (including an authentication failure).
- Live Docker e2e coverage for the Files and News triggers under OAuth2: activated polling, pickers and leak checks.

### Changed

- Calendar Update Fields **All Day** is now a **Keep Current** (default) / **All Day** / **Timed** option; saved boolean values, and expressions that return a boolean, `"true"`/`"false"` or `1`/`0`, keep their old meaning.
- Calendar: a full URL in **Calendar** must be on the same server (protocol, host and port) as the credential's Base URL.
- Calendar Update on `DURATION`-only events can now change Start, All Day or Timezone without End: `DURATION` is kept for timed events and whole-day all-day events. Switching to all-day with a time-of-day `DURATION` writes `DTEND` (Start + `DURATION`, rounded up to whole days) and removes `DURATION`. A zero, negative or malformed `DURATION` gives a clear error. Setting End still writes `DTEND` and removes `DURATION`.

### Security

- Calendar: requests, and the credentials they carry, no longer go to another server when **Calendar** holds a full URL of that server.
- Calendar Update: a **Timezone** with line breaks or ICS delimiters is rejected instead of being written into the event.
- Files and Files Trigger folder pickers: a later page of cached folder names is only served to a credential with the same app password or access token, not to any credential with the same server URL and username.

### Fixed

- Calendar Update: adding **All Day** to Update Fields without changing it no longer fails the update on all-day events.
- Deck responses accept new server fields (e.g. `teamId`, `shareToken`, `externalId`) instead of rejecting them.
- News requests send `OCS-APIRequest: true` so OAuth2 Bearer sessions pass Nextcloud's CORS middleware on write routes.
- Calendar Update rejects a UTC offset such as `+02:00` in **Timezone** instead of writing it as a `TZID`.
- Calendar Create and Update reject control characters in ICS parameter values, so a parameter can no longer add lines to the stored event.
- Calendar Get Many no longer stalls on a malformed calendar reply while reading `DTSTART`.

## [0.3.3]

> 13 Aug 2026

### Added

- Calendar event **Update Fields** collection (summary, description, start, end, location, all-day, timezone) with GET → ICS AST patch → PUT; preserves non-edited structure (RRULE, ATTENDEE, VALARM, X-*, UID) and bumps SEQUENCE / refreshes DTSTAMP on meaningful changes.
- Calendar-owned bidirectional ICS translator (`nodes/NextcloudCalendar/ics/`) used by Create and Update.
- Optional **Location** on Calendar event Create; empty DESCRIPTION/LOCATION omitted from create payloads.
- `webUrl` on Calendar event Create / Get / Get Many / Update — Nextcloud Calendar UI deep link for the CalDAV object (path segments encoded like CalDAV URLs).
- Deck card Update whitelist builder (`buildCardUpdatePayload`) so PUTs no longer round-trip nested/read-only GET fields.
- Suite Update Convention (`context/foundation/update-convention.md`) for whitelist-merge, sparse PUT, and CalDAV AST-patch Update patterns.
- Live verification layout under `test/n8n-cli/` (hybrid `@n8n/cli` + Webhook/`curl`), including Deck, Calendar, and Files workflow artifacts and a faker-based rich Calendar fixture generator.

### Changed

- Calendar event Update no longer requires summary/start/end at the top level; identity is calendar + event ID only.
- Calendar Update Fields: empty Timezone is omitted (keeps current TZID); UTC `Z` dateTimes convert to wall time in the preserved TZID before writing floating DATE-TIME.
- Deck card Update uses the writable-scalar whitelist instead of `mergeDefined(fullGet, patch)`.
- Files share Update uses a Google-style **Update Fields** collection (permissions, password, expireDate, publicUpload); sparse PUT via `buildShareUpdateBody` is unchanged.
- Files execute errors keep specific OCS Share API 404 messages (e.g. past expireDate) instead of always rewriting them to "Resource not found".
- Files OCS requests use `ignoreHttpStatusErrors` so Nextcloud's `ocs.meta.message` (including localized past-expireDate text) is surfaced instead of n8n's generic 404 NodeApiError.

### Fixed

- Calendar Update refuses turning off All Day without Start and End (avoids invalid bare `YYYYMMDD` DATE-TIME).
- Calendar Update on `DURATION`-only events: clear error for date/timezone/all-day patches; setting End writes `DTEND` and removes `DURATION`.
- Calendar same-day timed → all-day bumps exclusive `DTEND` by one day (RFC 5545).
- Calendar Create/Update ISO dateTimes with offsets or non-ms fractional seconds normalize to valid ICS DATE-TIME.
- Calendar ICS patch collapses duplicate properties on set (no stale earlier SUMMARY/etc.).

#### 0.3.2

> 29 July 2026

- init [`f2675d0`](https://github.com/kacpergolasz/n8n-nodes-nextcloud/commit/f2675d016d7083380899691353cba9c7423d816a)
- feat(shared-basic-auth-calendar): Calendar node + canary cutover (p2) [`54fccbb`](https://github.com/kacpergolasz/n8n-nodes-nextcloud/commit/54fccbb9268e05a50394fcd80096fd44364957f8)
- updates typescript [`a58758a`](https://github.com/kacpergolasz/n8n-nodes-nextcloud/commit/a58758a363d4184477521c7a2a9fef8430dc622d)
