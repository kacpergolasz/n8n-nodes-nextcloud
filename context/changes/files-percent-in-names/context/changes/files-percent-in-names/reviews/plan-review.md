<!-- PLAN-REVIEW-REPORT -->
# Plan Review: A % in a file name breaks folder listing and the trigger

- **Plan**: context/changes/files-percent-in-names/plan.md
- **Mode**: Deep
- **Date**: 2026-12-24
- **Verdict**: REVISE → SOUND after fixes
- **Findings**: 1 critical, 3 warnings, 0 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | FAIL |

## Grounding

8/8 paths ✓. Symbols ✓: `relativePathFromFilesHref`, `parseDirectoryListingFromMultistatus`, `loadDirectoryListing`, `collectPathEntriesRecursive`, `clearPathListSearchCache`, `getNextcloudCredentials`, `httpRequestWithAuthentication`. Brief↔plan ✓.

Riskiest claims checked directly in the code:
- There is a single parser caller: confirmed (`FilesFolder.repository.ts:70`; `GenericFunctions.ts` only re-exports it).
- The trigger can reach the real parser through a stubbed HTTP helper: confirmed, but the poll context needs more (F2).
- The picker test is simple: no. It crawls recursively and caches (F3).
- The e2e can upload through the Files node: the harness has no binary-input precedent (F4).

## Findings

### F1 — Phase 1 manual bullet has no Progress row

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 — Success Criteria → Manual Verification
- **Detail**: `- None. Phase 2 automates the live-server check.` is a Success Criteria bullet with no matching `1.N` row in `## Progress`. That breaks the Progress↔Phase contract that `/10x-implement` parses.
- **Fix**: Turn the bullet into plain prose ("No manual step in this phase…").
- **Decision**: FIXED. The bullet is now prose, and Progress is unchanged.

### F2 — Trigger real-path test: poll context lacks credentials and authentication

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §6
- **Detail**: `FilesClient.fromN8nContext` resolves credentials through `getNextcloudCredentials` (`nodes/shared/nextcloudCredentials.ts:142`). That function reads `getNodeParameter('authentication')` and `context.getCredentials`, not the mocked `GenericFunctions.getCredentials`. The test's `createPollContext` throws `Unknown parameter` for `authentication` and has no `getCredentials` or `httpRequestWithAuthentication`.
- **Fix**: Name these three context needs in the §6 Contract.
- **Decision**: FIXED. Added to the Phase 1 §6 Contract.

### F3 — Picker test: recursive crawl and module cache

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1 §5
- **Detail**: `getFolders` → `collectPathEntriesRecursive` (`GenericFunctions.ts:158`) PROPFINDs every listed folder down to depth 15, so a single canned multistatus would loop or misattribute. Results also live in the module-level `PATH_LIST_SEARCH_CACHE`, which can leak between tests.
- **Fix**: Make the stub answer by URL; the second PROPFIND going to `…/50%25` is the round-trip assertion. Call `clearPathListSearchCache()` in `beforeEach`.
- **Decision**: FIXED. Added to the Phase 1 §5 Contract.

### F4 — E2E "upload with the Files node" has no binary-input precedent

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 2 §1
- **Detail**: No e2e test builds a binary item (`grep upload|binary test/e2e` is empty). Uploading through the node would add a workflow-construction problem unrelated to the bug. The behaviour under test is listing: hrefs that Nextcloud itself encodes.
- **Fix**: Seed the folder and files in test setup with direct WebDAV `MKCOL` / `PUT` (Basic Auth, per-segment encoded), and run only Folder List and the picker through n8n.
  - Strength: tests exactly the inbound parsing with server-produced hrefs; no new harness machinery.
  - Tradeoff: outbound upload of `%` names is not exercised live (it is already unit-covered by `buildFilesUrl`).
  - Confidence: HIGH. `buildFilesUrl` already encodes per segment and has unit tests.
  - Blind spot: the exact HTTP helper in `test/e2e/http.ts` for Basic Auth requests is left to the implementer.
- **Decision**: FIXED. Phase 2 §1 now seeds over WebDAV; the overview and the brief were updated to match.
