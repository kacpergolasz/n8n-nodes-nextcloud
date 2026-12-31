---
project: "Nextcloud community node (complete integration)"
version: 1
status: draft
created: 2026-07-18
updated: 2026-12-30
prd_version: 1
main_goal: quality
top_blocker: none
---

# Roadmap: Nextcloud community node (complete integration)

> Derived from `context/foundation/prd.md` (v1) + auto-researched codebase baseline.
> Edit-in-place; archive when superseded.
> Slices below are listed in dependency order. The "At a glance" table is the index.

## Vision recap

n8n lacks a complete Nextcloud suite: core only offers a thin file surface, and Calendar, Deck, Talk, and the rest are not first-class. Automation builders on self-hosted Nextcloud need a coherent community package that mirrors the Google node-panel shape — separate app nodes, one shared credential, resource pickers — without stitching incomplete packages or staying on Google.

## North star

**S-01: user can create a shared Basic Auth credential and run Calendar operations with useful outputs (including list-or-type resource pickers)** — this is the north star: the smallest end-to-end slice whose successful delivery would prove the core hypothesis — that a Google-alternative Nextcloud suite in n8n works via one shared credential — and it is the Primary Success Criteria first proven path, placed as early as Prerequisites allow because everything else only matters if this works.

## At a glance

| ID | Change ID | Outcome (user can …) | Prerequisites | PRD refs | Status |
|---|---|---|---|---|---|
| S-02 | shared-oauth2-credential | create and use shared OAuth2 credential across suite nodes (proven on Calendar) | S-01 | FR-002 | proposed |
| S-15 | oauth2-for-files-deck-and-news | use the shared OAuth2 credential on Files, Deck and News action nodes | S-02 | FR-002 | proposed |
| S-16 | oauth2-for-files-trigger-and-news-trigger | use the shared OAuth2 credential on the Nextcloud Files Trigger and Nextcloud News Trigger | S-02, S-15 | FR-002 | proposed |
| S-05 | nextcloud-talk | automate Nextcloud Talk | S-01 | FR-006 | proposed |
| S-08 | suite-pagination | get consistent Get Many across Calendar/Deck/Files (+ Talk/Tasks/Contacts as they land) with News Item envelope (`{ items, nextOffset }`), including reliable Calendar CalDAV listing | S-01, S-06 | US-01, FR-001 | proposed |
| S-09 | suite-partial-update | update Calendar/Deck/Talk/Tasks/Contacts entities with only changed fields (safe GET→whitelist-merge→PUT) | S-01, S-04 | US-01, FR-001, FR-005 | proposed |
| S-11 | nextcloud-tasks | automate Nextcloud Tasks | S-01 | — | proposed |
| S-12 | nextcloud-contacts | automate Nextcloud Contacts (port from core n8n Nextcloud node) | S-01 | FR-007 | proposed |
| S-13 | suite-webhook-triggers | use webhook triggers for suite changes (especially Talk) | S-01, S-05 | FR-010 | proposed |
| S-14 | news-api-v2 | migrate Nextcloud News node to News API v2 when upstream is production-ready | S-06 | FR-008 | proposed |
| F-03 | pin-mock-from-types | (foundation) generate n8n pin-data fixtures from entity TypeScript types for UI mocking | F-02 | — | proposed |
| F-04 | refactor-current-apis | (foundation) suite nodes use typed API clients + Zod-validated repositories (Deck reference pattern) instead of ad-hoc GenericFunctions HTTP | F-02, S-04 | — | proposed |
| F-05 | adjust-news-api-n8n-standard | (foundation) adjust Nextcloud News API surface to n8n suite standards after client/repository migration | F-04 (News), S-06 | FR-008 | proposed |

### Done
| F-01 | local-community-node-verify | (foundation) package builds and runs via local n8n community-node link for verification | — | FR-003 | done |
| S-01 | shared-basic-auth-calendar | create shared Basic Auth credential, run Calendar events, pick resources from lists or manually | F-01 | US-01, FR-001, FR-011 | done |
| F-02 | validation-refactoring | (foundation) validated parameter/response parsing replaces `as Type` casts | S-01 | — | done |
| S-03 | nextcloud-files-drive | automate Nextcloud Files/Drive at legacy-standard coverage | S-01 | FR-004 | done |
| S-04 | nextcloud-deck | automate Nextcloud Deck (boards/cards) | S-01 | FR-005 | done |
| S-06 | nextcloud-news | automate Nextcloud News | S-01 | FR-008 | done |
| S-07 | suite-polling-triggers | use polling triggers for suite changes | S-01 | FR-009 | done |

## Streams

Navigation aid — groups items that share a Prerequisites chain. Canonical ordering still lives in the dependency graph below; this table is the proposed reading order across parallel tracks.

| Stream | Theme | Chain | Note |
|---|---|---|---|
| A | Credential & Calendar proof | `F-01` → `S-01` → `S-02` | Quality-first validation path; OAuth follows once Calendar proves the shared credential. Suite Get Many / CalDAV depth lives in Stream D (`S-08`). |
| B | Suite apps | `S-03` / `S-04` / `S-05` / `S-06` → `S-14` / `S-11` / `S-12` | Parallel after `S-01`; joins Stream A at the shared credential. News API v2 (`S-14`) follows the v1.3 News node. |
| C | Triggers | `S-07` / `S-13` | Polling after Calendar exists; webhooks after Talk (`S-05`) for FR-010 value. |
| D | Quality / debt | `F-02` / `F-03` / `F-04` / `F-05` / `S-08` / `S-09` | Cross-cutting validation helpers, pin-data fixtures from entity types, API client + repository refactor (Deck reference), News n8n-standard alignment, suite-wide Get Many (News Item envelope + reliable Calendar CalDAV), and safe partial Update; can run in parallel once patterns exist (`S-01` / `S-04` / `S-06`). |

## Baseline

What's already in place in the codebase as of `2026-07-18` (auto-researched + user-confirmed).
Foundations below assume these are present and do NOT re-scaffold them.

- **Frontend:** partial — no web SPA; n8n node UI via property descriptions only (`nodes/**`, package build tooling)
- **Backend / API:** partial — starter GithubIssues/Example nodes and credentials; no Nextcloud suite nodes yet (prior Calendar art outside this package)
- **Data:** per tech-stack.md — no package database; n8n hosts persistence
- **Auth:** per tech-stack.md — n8n hosts auth; package only defines credential types (currently starter stubs, not Nextcloud)
- **Deploy / infra:** present — GitHub Actions CI + npm publish workflows
- **Observability:** absent — no package-level error tracking or metrics

## Foundations

### F-01: Local community-node verification path

- **Outcome:** (foundation) package builds and runs via the local n8n community-node path so suite work can be verified before npm publish.
- **Change ID:** local-community-node-verify
- **PRD refs:** FR-003
- **Unlocks:** S-01 (and every later slice's local verification path)
- **Prerequisites:** —
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Sequenced first so Calendar quality work is never planned without a runnable local check; failure mode is shipping nodes that cannot be exercised in n8n.
- **Status:** done

### F-02: Validation refactoring (no `as Type` casts)

- **Outcome:** (foundation) node parameter reads and API response shaping use explicit validation/parsing helpers (e.g. `parseShareId`-style functions) instead of `as Type` casts throughout the package.
- **Change ID:** validation-refactoring
- **PRD refs:** —
- **Unlocks:** safer multi-item runs and expression-driven parameters across all suite nodes; F-03 (typed entity contracts as input to pin-mock fixtures)
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-04, S-05, S-06, S-07, S-08, S-09, S-11, S-12, S-13, F-03
- **Blockers:** —
- **Unknowns:** Whether to standardize on hand-rolled guards, a shared helper module, or a schema library (e.g. Zod) for n8n parameter shapes.
- **Risk:** Widespread `as boolean` / `as string` / `as IDataObject` casts today hide runtime type errors; leaving this untracked lets bad expression values fail late or silently misbehave.
- **Status:** done

### F-03: Pin-mock fixtures from entity TypeScript types

- **Outcome:** (foundation) developer can run a package command that turns suite entity TypeScript types (e.g. `DeckCard`, `NewsItem`, `FilesInterface` shapes) into n8n pin-data fixtures shaped as `[{ "json": { … } }]`, then paste or import them into the editor OUTPUT pin/mock flow for consistent UI testing without live Nextcloud calls.
- **Change ID:** pin-mock-from-types
- **PRD refs:** —
- **Unlocks:** faster local workflow verification and edge-case mock setups across suite nodes without relying on live API responses
- **Prerequisites:** F-02
- **Parallel with:** S-02, S-05, S-08, S-09, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** Generate sample JSON directly vs JSON Schema intermediate (`ts-json-schema-generator` / Zod → faker); whether fixtures live as committed `fixtures/*.json` next to `*Interface.ts` or are printed on demand; whether workflow `pinData` import is in scope vs paste-only.
- **Risk:** n8n UI pin/mock does not consume TypeScript types or JSON Schema — only concrete item JSON. Without a generate→fixture path, mocks drift from entity contracts and Schema Preview / MCP `prepare_test_pin_data` will not cover community-node types.
- **Status:** proposed

### F-04: Suite API client + repository refactor

- **Outcome:** (foundation) each suite node that still uses ad-hoc `GenericFunctions` HTTP (Calendar CalDAV, Files WebDAV/OCS, News REST, …) is migrated to the **Nextcloud Deck reference pattern**: per-node API client, Zod-validated entity repositories returning `Maybe<T>`, and thin resource handlers that unwrap at the boundary — not throwing through the repository layer.
- **Change ID:** refactor-current-apis
- **PRD refs:** —
- **Unlocks:** consistent, testable API boundaries across the suite; doc-driven client/repository generation via package skills; cleaner foundation for S-08 (pagination) and S-09 (partial update) without duplicating HTTP/parse logic in resources
- **Prerequisites:** F-02, S-04 (Deck ships the reference client + repository layout)
- **Parallel with:** F-03, S-02, S-05, S-08, S-09, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** Per-app client shape (CalDAV vs OCS vs REST); whether shared `Maybe` / response helpers live under `nodes/shared/`; migration order (Calendar first vs Files/News in parallel); how much of existing `GenericFunctions` stays as transport vs moves into clients.
- **Risk:** Leaving Calendar/Files/News on legacy GenericFunctions while Deck uses repositories splits error-handling and validation conventions; new suite work (S-08/S-09) would keep patching the old layer instead of the new one.
- **Status:** proposed

### F-05: Adjust News API to n8n standard

- **Outcome:** (foundation) Nextcloud News node API/resource surface is adjusted to match n8n suite standards (operation shapes, Get Many contracts, error messaging, and related conventions) once the F-04 News client + repository migration is in place.
- **Change ID:** adjust-news-api-n8n-standard
- **PRD refs:** FR-008
- **Unlocks:** News behaves like other suite nodes for authors; reduces one-off News UX/API quirks before S-08 suite Get Many expands further
- **Prerequisites:** F-04 (News phase), S-06
- **Parallel with:** F-03, S-02, S-05, S-08, S-09, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** Which News operations diverge from suite conventions today (folder/feed Get Many vs Item envelope, binary favicon, mark-action naming); whether changes are resource-only or also require property-description / UX updates.
- **Risk:** Leaving News on a post-refactor but pre-standard surface keeps author friction and makes suite-wide pagination/update work harder to apply evenly.
- **Status:** proposed

## Slices

### S-01: Shared Basic Auth + Calendar

- **Outcome:** user can create a shared Nextcloud Basic Auth credential, run Calendar event operations with useful workflow outputs, and pick remote resources via loaded lists with manual-input fallback — without secrets in outputs or errors.
- **Change ID:** shared-basic-auth-calendar
- **PRD refs:** US-01, FR-001, FR-011
- **Prerequisites:** F-01
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —
- **Risk:** North star and quality gate for the shared-credential contract; if this is weak, later suite nodes inherit a bad pattern.
- **Status:** done

### S-08: Suite Get Many (News Item envelope + Calendar CalDAV)

- **Outcome:** user gets consistent Get Many across the suite matching the **Nextcloud News → Item → Get Many** contract: one n8n item per call shaped as `{ items: [...], nextOffset: number | null }` (empty lists still return the envelope), UI **Limit** + **Offset** (cursor when the API allows), optional filters left empty mean “do not apply,” and shared pagination helpers — real server cursor where supported, documented client-limit only where not. Includes fixing **Calendar** beyond the truncated PROPFIND page (likely `REPORT` `calendar-query` and/or paging) so Calendar can adopt the same envelope honestly. Covers **Calendar / Deck / Files** now; extends to **Talk / Tasks / Contacts** Get Many as those apps land.
- **Change ID:** suite-pagination
- **PRD refs:** US-01, FR-001 (extends to other FRs as app slices land)
- **Prerequisites:** S-01, S-06
- **Parallel with:** S-09, S-02, S-05, S-07, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** Exact Nextcloud/Sabre truncation rules for PROPFIND + `calendar-data`; whether `calendar-query` REPORT alone is enough or sync-collection / offset+limit is required; which Deck/Files endpoints expose a true cursor vs remain client-slice; whether folder/feed-style Get Many that are naturally small lists keep client-limit while still adopting the `{ items, nextOffset }` envelope (with `nextOffset: null`).
- **Risk:** Today Calendar under-fetches via truncated PROPFIND, and most other suite `getAll` ops fetch-all then `.slice(0, limit)` and emit one n8n item per entity. Splitting “fix Calendar listing” from “adopt the News envelope” duplicates pagination work; one suite slice keeps listing reliability and UX contract together.
- **Status:** proposed

### S-09: Suite partial Update (safe whitelist merge)

- **Outcome:** user can Update suite entities by supplying only changed fields — node performs GET → whitelist-merge → PUT (or CalDAV equivalent) instead of re-sending full entities or round-tripping read-only/nested API metadata. Covers **Calendar events**, **Deck cards** (and align Deck boards with the same helper pattern), then extends the same contract to **Talk / Tasks / Contacts** Update ops as those apps land (and any other suite Update that today spreads a full GET into PUT).
- **Change ID:** suite-partial-update
- **PRD refs:** US-01, FR-001, FR-005 (extends to FR-006 / FR-007 / Tasks as those slices land)
- **Prerequisites:** S-01, S-04
- **Parallel with:** S-08, S-02, S-05, S-06, S-07, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** Per-app writable field sets (Calendar all-day vs timed / timezones; Deck card vs board; Talk/Tasks/Contacts once APIs are chosen); whether a shared `build*UpdatePayload` helper lives under `nodes/shared/` or stays node-local with a documented suite convention.
- **Risk:** Today Calendar Update forces full re-supply; Deck card Update uses `mergeDefined` on the full GET (read-only/nested fields can fail PUT or clobber metadata). Leaving this per-app duplicates the same bug class; one suite slice keeps the safe-merge pattern consistent.
- **Status:** proposed

### S-02: Shared OAuth2 credential

- **Outcome:** user can create and use a shared Nextcloud OAuth2 credential across suite nodes, proven against Calendar.
- **Change ID:** shared-oauth2-credential
- **PRD refs:** FR-002
- **Prerequisites:** S-01
- **Parallel with:** S-03, S-04, S-05, S-06, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Same must-have priority as Basic Auth in the PRD; sequenced immediately after the north star so quality does not leave OAuth as an afterthought.
- **Status:** proposed

### S-15: OAuth2 for Files, Deck and News

- **Outcome:** user can run Files, Deck and News action nodes with the shared Nextcloud OAuth2 credential (Basic Auth unchanged, pickers and error scrubbing included).
- **Change ID:** oauth2-for-files-deck-and-news
- **PRD refs:** FR-002
- **Prerequisites:** S-02
- **Parallel with:** S-05, S-08, S-09, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Deck and News REST paths must accept the OAuth2 Bearer token; settled live by the e2e suite. Action nodes only; triggers follow in S-16. Talk joins when S-05 lands.
- **Follow-ups:** S-16 / #87 (OAuth2 for Files Trigger and News Trigger), S-05 (Talk).
- **Status:** proposed

### S-16: OAuth2 for Files Trigger and News Trigger

- **Outcome:** user can use the shared Nextcloud OAuth2 credential on the Nextcloud Files Trigger and Nextcloud News Trigger (Basic Auth unchanged, pickers and error scrubbing included).
- **Change ID:** oauth2-for-files-trigger-and-news-trigger
- **PRD refs:** FR-002
- **Prerequisites:** S-02, S-15
- **Parallel with:** S-05, S-08, S-09, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Polling and load-options contexts read node parameters with a different signature than execute contexts; the shared reader must keep the Basic Auth fallback for saved workflows.
- **Status:** proposed

### S-03: Nextcloud Files/Drive

- **Outcome:** user can automate Nextcloud Files/Drive at legacy-standard coverage (file/folder/share-style operations).
- **Change ID:** nextcloud-files-drive
- **PRD refs:** FR-004
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-04, S-05, S-06, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Addresses the thin core file pain; kept vertical and parallel with other suite apps so Files depth does not block Deck/Talk/News.
- **Status:** done

### S-04: Nextcloud Deck

- **Outcome:** user can automate Nextcloud Deck boards and cards.
- **Change ID:** nextcloud-deck
- **PRD refs:** FR-005
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-05, S-06, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Author-priority suite app; parallel after shared credential to avoid serializing the whole suite.
- **Status:** done

### S-05: Nextcloud Talk

- **Outcome:** user can automate Nextcloud Talk.
- **Change ID:** nextcloud-talk
- **PRD refs:** FR-006
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-04, S-06, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Talk ships as actions-first; webhook trigger value is tracked separately in S-13 (FR-010).
- **Status:** proposed

### S-06: Nextcloud News

- **Outcome:** user can automate Nextcloud News.
- **Change ID:** nextcloud-news
- **PRD refs:** FR-008
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-04, S-05, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Author-priority niche app; kept as its own vertical slice so it neither blocks nor hides inside Files. Ships against **News API v1.3** (fully implemented); API v2 is draft-only and tracked as follow-up **S-14**.
- **Status:** done

### S-14: Nextcloud News API v2 migration

- **Outcome:** user can keep automating Nextcloud News after the node migrates from API v1.3 to News API v2 once upstream marks v2 production-ready (sync-oriented routes, ETag caching, reduced payloads).
- **Change ID:** news-api-v2
- **PRD refs:** FR-008
- **Prerequisites:** S-06
- **Parallel with:** S-02, S-05, S-07, S-08, S-09, S-11, S-12, S-13, F-02
- **Blockers:** Upstream Nextcloud News API v2 remains a draft / incomplete (see https://nextcloud.github.io/news/developer/ and https://nextcloud.github.io/news/api/api-v2/).
- **Unknowns:** When v2 is fully implemented; breaking vs additive migration path for existing workflows; whether dual-version support is needed during transition.
- **Risk:** Building S-06 on v2 today would target an incomplete API; parking the migration as an explicit follow-up keeps S-06 shippable on v1.3 without losing the upgrade path.
- **Status:** proposed

### S-07: Suite polling triggers

- **Outcome:** user can use polling triggers for suite changes.
- **Change ID:** suite-polling-triggers
- **PRD refs:** FR-009
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-04, S-05, S-06
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Top trigger priority in the PRD; starts once Calendar exists and expands as suite apps land — do not wait for every app before the first polling path.
- **Status:** done

### S-11: Nextcloud Tasks

- **Outcome:** user can automate Nextcloud Tasks (task lists and tasks).
- **Change ID:** nextcloud-tasks
- **PRD refs:** —
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-04, S-05, S-06, S-07, S-08, S-09, S-12, S-13, F-02
- **Blockers:** —
- **Unknowns:** Tasks REST/CalDAV surface on target Nextcloud versions; minimum viable operation set vs Google Tasks mirror.
- **Risk:** No dedicated PRD FR yet; kept as a suite-app vertical slice so Tasks does not hide inside Deck or Calendar.
- **Status:** proposed

### S-12: Nextcloud Contacts

- **Outcome:** user can automate Nextcloud Contacts by porting/adapting the Contacts surface from core n8n's `nodes-base` Nextcloud node into this community package (shared credential, resource pickers).
- **Change ID:** nextcloud-contacts
- **PRD refs:** FR-007
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-04, S-05, S-06, S-07, S-08, S-09, S-11, S-13, F-02
- **Blockers:** —
- **Unknowns:** Which Contacts operations exist in core n8n today; CardDAV vs OCS/API coverage needed for parity.
- **Risk:** PRD nice-to-have (FR-007); porting avoids re-inventing CardDAV contact ops but must align with the shared-credential contract.
- **Status:** proposed

### S-13: Suite webhook triggers

- **Outcome:** user can use webhook triggers for suite changes, especially Talk-related events (FR-010).
- **Change ID:** suite-webhook-triggers
- **PRD refs:** FR-010
- **Prerequisites:** S-01, S-05
- **Parallel with:** S-02, S-03, S-04, S-06, S-07, S-08, S-09, S-11, S-12, F-02
- **Blockers:** —
- **Unknowns:** Nextcloud webhook registration model per app; Talk-specific payload shapes and HMAC/secret verification in n8n.
- **Risk:** Lower priority than polling (S-07) in the PRD, but explicitly coupled to Talk value; sequenced after Talk actions exist.
- **Status:** proposed

## Backlog Handoff

| Roadmap ID | Change ID | Suggested issue title | Ready for `/10x-plan` | Notes |
|---|---|---|---|---|
| F-01 | local-community-node-verify | Make package runnable via local n8n community-node link | yes | Run `/10x-plan local-community-node-verify` — unlocks north star |
| S-01 | shared-basic-auth-calendar | Shared Basic Auth + Nextcloud Calendar (+ resource pickers) | no | After F-01 |
| S-08 | suite-pagination | Suite Get Many (News Item envelope + reliable Calendar CalDAV; Deck/Files + Talk/Tasks/Contacts as they land) | no | After S-01 + S-06; News Item Get Many is the reference |
| S-09 | suite-partial-update | Suite Update with only changed fields (Calendar/Deck + Talk/Tasks/Contacts as they land) | no | After S-01 + S-04; safe GET→whitelist-merge→PUT |
| S-02 | shared-oauth2-credential | Shared Nextcloud OAuth2 credential (prove on Calendar) | no | After S-01; parallel with suite apps |
| S-03 | nextcloud-files-drive | Nextcloud Files/Drive legacy-standard node | no | After S-01; parallel suite |
| S-04 | nextcloud-deck | Nextcloud Deck boards/cards node | no | After S-01; parallel suite |
| S-05 | nextcloud-talk | Nextcloud Talk node | no | After S-01; webhook triggers in S-13 |
| S-06 | nextcloud-news | Nextcloud News node | yes | After S-01; parallel suite; API v1.3 (v2 → S-14) |
| S-14 | news-api-v2 | Migrate Nextcloud News node to API v2 | no | After S-06; blocked on upstream v2 readiness |
| S-07 | suite-polling-triggers | Polling triggers for Nextcloud suite changes | no | After S-01; expands with apps |
| S-11 | nextcloud-tasks | Nextcloud Tasks node | no | After S-01; parallel suite |
| S-12 | nextcloud-contacts | Nextcloud Contacts node (port from core n8n) | no | After S-01; FR-007 nice-to-have |
| S-13 | suite-webhook-triggers | Webhook triggers for Nextcloud suite (Talk-first) | no | After S-01 + S-05; FR-010 |
| F-02 | validation-refactoring | Replace `as Type` casts with validation helpers | no | After S-01; cross-cutting quality |
| F-03 | pin-mock-from-types | Generate n8n pin-data fixtures from entity TypeScript types | yes | After F-02; DX for UI pin/mock — sample `[{ json }]` not schema-in-UI |
| F-04 | refactor-current-apis | Refactor suite nodes to API client + repository layer (Deck reference) | yes | After F-02 + S-04; Calendar/Files/News migration — run `/10x-research refactor-current-apis` first |
| F-05 | adjust-news-api-n8n-standard | Adjust News API to n8n suite standards | no | After F-04 News phase; follow-on to News client/repository migration |

## Investigations

### Cross-node `resource` parameter index audit

- **Source:** Bugbot review 2026-07-19 — `nodes/NextcloudDeck/NextcloudDeck.node.ts:130-134`
- **Issue:** `execute` reads `resource` via `getNodeParameter('resource', 0)` while every other parameter uses loop index `i`. In multi-item runs where `resource` is driven by an expression, every item is dispatched using the first item's resource.
- **Scope:** Audit all suite node `execute` implementations (`NextcloudDeck`, `NextcloudFiles`, `NextcloudCalendar`, and future nodes).
- **Known baseline (2026-07-19):** `NextcloudDeck` uses index `0`; `NextcloudFiles` uses index `i`; `NextcloudCalendar` has no `resource` parameter.
- **Outcome (2026-12-11):** Deck was already fixed in `dee54d5` (per-file handler split, 2026-07-19); Files, News and Calendar read `resource` / `operation` at index `i`. `getNodeParameter('authentication', 0)` in Calendar is intentional (credentials are node-level).
- **Guard:** `npm run lint:safety` bans `getNodeParameter('resource' | 'operation', 0)` under `nodes/**`; multi-item `execute()` tests for Deck, Files and News (`nodes/*/test/*.execute.test.ts`) run in CI. Change: `deck-resource-item-index`.
- **Status:** done (2026-12-11, #62)

### ICS date / duration value class (Calendar follow-up)

- **Source:** Bugbot review 2026-08-01 during S-09 — same-day timed → all-day patch needed an ad-hoc `addOneIcsDate` exclusive-end bump in `patchEvent.ts`.
- **Issue:** ICS DATE / DATE-TIME / DURATION rules (RFC 5545 exclusive DTEND, all-day vs timed, DURATION vs DTEND, TZID floating) are scattered across `ics/dates.ts`, `patchEvent.ts`, and GenericFunctions helpers as free functions with easy-to-miss edge cases.
- **Follow-up:** Introduce a dedicated class (or small type + methods) for ICS date and duration values — parse, normalize, add days, convert all-day ↔ timed, enforce exclusive end — and migrate Calendar patch/build paths onto it. Revisit when Tasks/Contacts CalDAV surfaces need the same rules.
- **Prerequisites:** S-09 Calendar Update path stable.
- **Status:** proposed

### Calendar timezone-only Update shifts event instant

- **Source:** Bugbot review 2026-08-13 during S-09 — `nodes/NextcloudCalendar/ics/patchEvent.ts` (~227–250); cross-checked against `context/changes/suite-partial-update/` (new gap; not in follow-ups).
- **Issue:** Changing only `timezone` on a TZID floating event rebuilds DTSTART/DTEND via `existingValueAsIsoish` + `isoToFloatingIcsDateTimeInTzid`. Floating (no `Z`/offset) digits are treated as already-local wall-clock in the *new* TZID, so the absolute instant moves by the offset delta and SEQUENCE bumps. Existing overlay unit test covers UTC→TZID only; Phase 1–4 F1 fixed `Z` → preserved-TZID conversion, not TZID→TZID rebinding. Plan/convention only document orphan `VTIMEZONE`.
- **Follow-up:** When timezone changes and start/end are not in the patch, convert the existing instant from the old TZID into wall-clock in the new TZID (or document intentional wall-clock preserve). Fits the ICS date/duration value-class investigation above.
- **Prerequisites:** S-09 Calendar Update path stable.
- **Status:** proposed

### Calendar Update Fields `allDay` boolean default footgun

- **Source:** Bugbot review 2026-08-13 during S-09 — `nodes/NextcloudCalendar/resources/event/index.ts` (~122–128); cross-checked against `context/changes/suite-partial-update/` (new; same class as Phase 1–4 F2 for empty timezone).
- **Issue:** Update Fields `allDay` defaults to `false`. Adding that option alone puts `allDay: false` in the patch. On an existing all-day event, `patchEventCalendar` treats it as all-day → timed without Start/End and throws (guard from Phase 1–4 F3 follow-up is intentional; the collection default that triggers it is not).
- **Follow-up:** Match the Timezone omit pattern — do not treat collection-default `false` as an explicit toggle unless the user meant to change all-day mode (e.g. omit unless changed, or require Start/End only when flipping, with UI copy that adding All Day implies a mode change).
- **Prerequisites:** S-09 Calendar Update path stable.
- **Status:** addressed by #61 (calendar-allday-update-default)

## Open Roadmap Questions

1. **What is the minimum supported Nextcloud version (if any)?** — Owner: user. Block: none (does not gate planning).

## Parked

- **npm publish as a primary gate** — Why parked: Secondary Success Criteria; local community-node verification comes first (FR-003).
- **Google-only mirrors with no Nextcloud counterpart** — Why parked: PRD §Non-Goals.
- **Replacing or patching core n8n `nodes-base` Nextcloud** — Why parked: PRD §Non-Goals; community package only.
- **Windmill workflows** - Why parked: Don't know if relevant at all, see: https://docs.nextcloud.com/server/latest/admin_manual/windmill_workflows/index.html

## Done

- **F-01: (foundation) package builds and runs via the local n8n community-node path so suite work can be verified before npm publish.** — Archived 2026-07-18 → `context/archive/2026-07-18-local-community-node-verify/`. Lesson: —.
- **S-01: user can create a shared Nextcloud Basic Auth credential, run Calendar event operations with useful workflow outputs, and pick remote resources via loaded lists with manual-input fallback — without secrets in outputs or errors.** — Archived 2026-07-18 → `context/archive/2026-07-18-shared-basic-auth-calendar/`. Lesson: —.
- **S-04: user can automate Nextcloud Deck boards and cards.** — Archived 2026-07-18 → `context/archive/2026-07-18-nextcloud-deck/`. Lesson: —.
- **S-03: user can automate Nextcloud Files/Drive at legacy-standard coverage (file/folder/share-style operations).** — Archived 2026-07-18 → `context/archive/2026-07-18-nextcloud-files-drive/`. Lesson: —.
- **S-06: user can automate Nextcloud News.** — Archived 2026-07-21 → `context/archive/2026-07-20-nextcloud-news/`. Lesson: —.
- **S-07: user can use polling triggers for suite changes.** — Archived 2026-07-21 → `context/archive/2026-07-19-suite-polling-triggers/`. Lesson: —.
- **F-02: (foundation) node parameter reads and API response shaping use explicit validation/parsing helpers (e.g. `parseShareId`-style functions) instead of `as Type` casts throughout the package.** — Archived 2026-07-22 → `context/archive/2026-07-21-validation-refactoring/`. Lesson: —.
