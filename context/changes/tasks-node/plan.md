# Nextcloud Tasks Node Implementation Plan

## Overview

A new action node, **Nextcloud Tasks** (`nextcloudTasks`), that lists task lists and creates, reads, updates and deletes tasks over CalDAV. Issue #52, roadmap S-11 (listed there under the change id `nextcloud-tasks`).

Complexity: **MEDIUM**. One new node with about six operations and a second iCalendar component type (`VTODO`), plus a move of shared CalDAV/ICS code out of the Calendar node. No new credential, dependency or server app.

## Current State Analysis

- There is no Tasks code. README lists "Tasks (planned): task lists, tasks, and task triggers (CalDAV / Tasks app)".
- Nextcloud has no REST API for tasks. A task is a `VTODO` object in a CalDAV calendar, and a task list is a calendar whose `supported-calendar-component-set` includes `VTODO`. The Tasks app is only the web UI.
- The Calendar node already has what Tasks needs, but inside its own folder: an iCalendar parser and serializer that preserves unknown properties (`nodes/NextcloudCalendar/ics/parse.ts`, `serialize.ts`, `text.ts`, `types.ts`), a date value type (`ics/values/IcsDateValue.ts`), and URL helpers with a same-server check (`nodes/NextcloudCalendar/GenericFunctions.ts:260-333`).
- Deck, News and Files use a client plus repositories returning `Maybe<T>` (`nodes/shared/apiResult.ts`). Calendar is not migrated yet (`context/changes/refactor-current-apis`, phase 3).
- Operation tests run a node through `runExecute` with replies recorded from a live Nextcloud (`test/fixtures/replies/README.md`, "Testing a new app"). The harness app list is closed (`nodes/shared/test/executeHarness.ts:415`).

## Desired End State

A workflow can pick a task list, then create, get, list, update, complete and delete tasks, with Basic Auth or OAuth2. Editing a task keeps everything the node does not touch (subtask links, alarms, categories, custom properties). Verified by unit and operation tests, and by a live e2e run.

### Key Discoveries:

- `parseIcs` / `serializeIcs` are component-agnostic, so they handle `VTODO` unchanged (`nodes/NextcloudCalendar/ics/parse.ts`).
- One calendar (Nextcloud's default "Personal") can hold both events and tasks, so every task operation must check that the object is a `VTODO`.
- A `calendar-query` REPORT with a `VTODO` comp-filter returns only tasks and avoids the truncation seen with PROPFIND (`nodes/NextcloudCalendar/resources/event/getAll.ts`).
- Deck publishes read-only virtual calendars (`app-generated--deck--board-N`) that also advertise `VTODO`.
- The Tasks web app routes a task as `/apps/tasks/calendars/{listId}/tasks/{fileName}.ics`.

## What We're NOT Doing

- Polling or webhook triggers for tasks (provisional — PR thread Q2).
- Creating, renaming or deleting task lists (provisional — PR thread Q1).
- Creating or moving subtasks, moving a task between lists. `parent_uid` is output only.
- Editing categories, alarms, recurrence rules, location, URL or sort order. Advancing a recurring task.
- A Timezone field (stored `TZID` is kept on update).
- The `{ items, nextOffset }` envelope (S-08, #54 covers Tasks when it lands).
- Refactoring the Calendar node to repositories, or the rest of the shared-code dedup from #109.

## Implementation Approach

Move the reusable iCalendar and CalDAV pieces to `nodes/shared/` with no behaviour change, then build the node in the layout Deck, News and Files use: `tasks.client.ts`, `repositories/`, thin handlers in `resources/`. All `VTODO` rules live in `nodes/NextcloudTasks/ics/`. Reads ship before writes, so each phase has something to try.

## Design Pattern

**Pattern**: Repository — one module per kind of record (task list, task) owns the server calls and checks what comes back. The node gets typed results, never raw XML.

**Why here**: pickers and actions share the task-list call, and task reads are shared by Get, Update and Delete.

**Already used in**: `nodes/NextcloudNews/repositories/NewsFolder.repository.ts`, `nodes/NextcloudDeck/repositories/`.

**Simplest option without it**: the Calendar node's handlers calling HTTP directly. It loses because it is the layout the suite is migrating away from (roadmap F-04).

| ID  | What the finished code must show                                                                                                            | Checked by                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| D1  | No file under `nodes/NextcloudTasks/` imports from `nodes/NextcloudCalendar/`, and nothing under `nodes/shared/` imports from a node folder | Phase 1 and 2 automated: `grep` |
| D2  | Only `tasks.client.ts` makes HTTP requests; resource handlers call repositories                                                             | Review of phases 2 and 3        |

## Critical Implementation Details

- **Recurring tasks**: setting Status on a task with `RRULE` would complete or reopen the whole series, whereas the Tasks app moves it to the next occurrence. Update must reject a Status, Due or Start change on such a task with a clear error. Title, description and priority stay editable. When a file holds several `VTODO`s, the one without `RECURRENCE-ID` is the task.
- **Completion**: `STATUS`, `COMPLETED` and `PERCENT-COMPLETE` must change together, or the Tasks app shows a contradictory state.
- **Date types**: `DUE` and `DTSTART` must have the same value type (both date or both date-time), and `DUE` cannot coexist with `DURATION`.

## Phase 1: Shared iCalendar and CalDAV helpers

### Overview

Move what two nodes now need into `nodes/shared/`. No behaviour change.

### Changes Required:

#### 1. iCalendar core

**File**: `nodes/shared/ics/{types,parse,serialize,text}.ts`, `nodes/shared/ics/values/IcsDateValue.ts`

**Intent**: Move from `nodes/NextcloudCalendar/ics/`. Event-specific code (build, patch, projection, range, duration) stays in Calendar.

**Contract**: `nodes/NextcloudCalendar/ics/index.ts` keeps exporting the same names. `findFirstVEvent` stays available to Calendar.

#### 2. CalDAV helpers

**File**: `nodes/shared/caldav.ts`, `nodes/shared/httpStatus.ts`

**Intent**: Move XML text decoding, DAV href decoding, tag reading, calendar-home and collection URL resolution (with the same-server check), owner/collection id parsing and HTTP status extraction.

**Contract**: The URL resolvers take the label used in error messages, so Calendar says "Calendar" and Tasks says "Task list". `nodes/NextcloudCalendar/GenericFunctions.ts` and `shared/httpStatus.ts` re-export, so Calendar imports and tests stay as they are.

### Success Criteria:

#### Automated Verification:

- Existing tests pass unchanged: `npm test`
- Lint, safety lint and build pass: `npm run lint && npm run lint:safety && npm run build`
- D1: `nodes/shared/` imports nothing from a node folder: `grep -rn "Nextcloud[A-Za-z]*/" nodes/shared --include=*.ts` shows no import outside tests

---

## Phase 2: Tasks node with task lists and reads

### Overview

The node appears in n8n with **Task List → Get Many**, **Task → Get** and **Task → Get Many**.

### Changes Required:

#### 1. Node shell

**File**: `nodes/NextcloudTasks/NextcloudTasks.node.ts`, `.node.json`, `nextcloudTasks.svg`, `nextcloudTasks.dark.svg`, `listSearch/getTaskLists.ts`, `package.json`

**Intent**: Register the node with the suite's Authentication selector (Basic Auth default, OAuth2), `usableAsTool`, original icons, and a required **Task List** resource locator (From List, By ID) for task operations.

**Contract**: Resources `taskList` (`getAll`) and `task`. The picker filters by the typed text, case-insensitive (use the shared helper from #125 if it has merged). Errors are scrubbed; `continueOnFail` returns `{ error, statusCode }` with `pairedItem`; 404 reads "Task not found (404)" or "Task list not found (404)". Resource and operation are read per item.

#### 2. Client and repositories

**File**: `nodes/NextcloudTasks/tasks.client.ts`, `repositories/TaskList.repository.ts`, `repositories/Task.repository.ts`, `context/api/documentation/README.md`

**Intent**: CalDAV transport in the client, parsing and checks in repositories, returning `Maybe<T>`.

**Contract**: Task lists: PROPFIND Depth 1 on the calendar home asking `displayname`, `resourcetype`, `supported-calendar-component-set`. Keep calendars that support `VTODO`; drop deleted calendars and `app-generated--` collections (By ID still reaches them). Output `{ taskListId, name }`. Task list reads: REPORT `calendar-query` filtered on `VTODO`. Get: GET the `.ics`; an object with no `VTODO` fails with "not a task".

#### 3. VTODO projection

**File**: `nodes/NextcloudTasks/ics/projectTask.ts`

**Intent**: Turn a `VTODO` into node output, omitting absent properties.

**Contract**: `taskId` (file name without `.ics`), `taskListId`, `uid`, `summary`, `description`, `due`, `due_tzid`, `start`, `start_tzid`, `all_day`, `status` (`NEEDS-ACTION` when absent), `percent_complete`, `priority`, `categories`, `parent_uid` (`RELATED-TO` with no `RELTYPE` or `RELTYPE=PARENT`), `recurrence_rule`, `completed_at`, `created_at`, `updated_at`, `webUrl`.

#### 4. Get Many options

**File**: `nodes/NextcloudTasks/resources/task/`

**Intent**: Suite convention, one n8n item per task.

**Contract**: Return All, Limit (default 50), and **Include Completed** (default true; false drops `COMPLETED` and `CANCELLED`). The filter applies before the limit.

#### 5. Replies and tests

**File**: `test/e2e/record-replies.e2e.test.ts`, `test/fixtures/replies/tasks/`, `nodes/shared/test/executeHarness.ts`, `nodes/NextcloudTasks/test/`, `test/e2e/tasks-oauth2.e2e.test.ts`

**Intent**: Follow "Testing a new app". Record replies for all operations now (writes included), by dispatching the `E2E` workflow with `record_replies=true`. Add a live e2e suite for the reads.

**Contract**: The recorder creates its own `VTODO`-only list with `MKCALENDAR`, plus one event and one task in `personal`. Operation tests use at least two items with different parameters and assert requests, output and `pairedItem`. E2E covers OAuth2 and Basic Auth and the secret leak check.

### Success Criteria:

#### Automated Verification:

- Unit and operation tests pass, including picker filtering, the component-set filter and a non-task object: `npm test`
- Lint, safety lint and build pass: `npm run lint && npm run lint:safety && npm run build`
- Live read e2e passes in the `E2E` workflow (PR labelled `e2e`)
- D1: `grep -rn "NextcloudCalendar" nodes/NextcloudTasks` finds nothing

---

## Phase 3: Create, update, delete and docs

### Overview

Writes, plus the documentation that makes the node findable.

### Changes Required:

#### 1. VTODO build and patch

**File**: `nodes/NextcloudTasks/ics/buildTask.ts`, `patchTask.ts`

**Intent**: Build a minimal `VCALENDAR`/`VTODO`; patch a stored one in place so everything else survives (`context/foundation/update-convention.md`, CalDAV path).

**Contract**: Every write refreshes `DTSTAMP` and `LAST-MODIFIED`; `SEQUENCE` rises only on a real change. Status `COMPLETED` sets `COMPLETED` (kept if already completed) and `PERCENT-COMPLETE:100`. `NEEDS-ACTION` removes `COMPLETED` and `PERCENT-COMPLETE`. `IN-PROCESS` and `CANCELLED` remove `COMPLETED`, and a percentage of 100. `DUE` before `DTSTART` is rejected. Setting `DUE` removes `DURATION`, as does clearing `DTSTART`. Recurring rules as in Critical Implementation Details.

#### 2. Operations

**File**: `nodes/NextcloudTasks/resources/task/{create,update,delete}.ts`, `repositories/Task.repository.ts`

**Intent**: Create, Update and Delete.

**Contract**: Create: **Title** required; **Additional Fields**: Description, Due, Start, All Day, Priority, Status. `UID` equals the file name, and the PUT sends `If-None-Match: *`. Update: **Update Fields** with Title, Description, Due, Start, All Day (Keep Current / All Day / Timed), Priority (Keep Current / None / High 1 / Medium 5 / Low 9), Status (Keep Current / Needs Action / In Process / Completed / Cancelled); an empty collection is an error, an empty date or description clears it. Delete: GET first and refuse an object that is not a task, then DELETE.

#### 3. Docs and fixtures

**File**: `README.md`, `CHANGELOG.md`, `context/foundation/roadmap.md`, `test/fixtures/pin-data/`, `test/e2e/tasks-oauth2.e2e.test.ts`, `test/e2e/README.md`

**Intent**: Document the node and its limits (recurring tasks, last write wins, dates without an offset are written as floating time, as in Calendar), add pin-data for task and task list, extend e2e to writes.

**Contract**: Roadmap S-11 names `tasks-node`. E2E creates, completes, reads back and deletes a task.

### Success Criteria:

#### Automated Verification:

- Unit and operation tests pass, including preserved unknown properties, each status change, the recurring refusal and refusing to delete an event: `npm test`
- Lint, safety lint and build pass: `npm run lint && npm run lint:safety && npm run build`
- Live write e2e passes in the `E2E` workflow (PR labelled `e2e`)
- D2: `grep -rn "httpRequest" nodes/NextcloudTasks --include=*.ts` shows only `tasks.client.ts` outside tests

#### Manual Verification:

- A task created by the node shows correctly in the Nextcloud Tasks web app, and its `webUrl` opens it

---

## Testing Strategy

Unit tests for projection, build and patch; operation tests on recorded replies; live e2e for the real server's acceptance of what the node writes. The only manual step needs the Tasks web app's rendering.

## Migration Notes

New node only. Calendar behaviour and saved workflows are unchanged.

## References

- Issue: #52. Related: #54 (pagination), #109 (repository pattern), #125 (picker search)
- `context/foundation/update-convention.md`
- `test/fixtures/replies/README.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Shared iCalendar and CalDAV helpers

#### Automated

- [ ] 1.1 Existing tests pass unchanged
- [ ] 1.2 Lint, safety lint and build pass
- [ ] 1.3 D1: shared code imports nothing from a node folder

### Phase 2: Tasks node with task lists and reads

#### Automated

- [ ] 2.1 Unit and operation tests pass
- [ ] 2.2 Lint, safety lint and build pass
- [ ] 2.3 Live read e2e passes
- [ ] 2.4 D1: Tasks imports nothing from Calendar

### Phase 3: Create, update, delete and docs

#### Automated

- [ ] 3.1 Unit and operation tests pass
- [ ] 3.2 Lint, safety lint and build pass
- [ ] 3.3 Live write e2e passes
- [ ] 3.4 D2: only the client makes HTTP requests

#### Manual

- [ ] 3.5 Created task shows in the Tasks web app and webUrl opens it
