# Nextcloud Tasks Node — Plan Brief

> Full plan: `context/changes/tasks-node/plan.md`

## What & Why

A new **Nextcloud Tasks** node so workflows can automate task lists and tasks (#52, roadmap S-11).

## Starting Point

No Tasks code exists. Nextcloud tasks are `VTODO` objects in CalDAV calendars, and the Calendar node already has the parser, date type and URL helpers for CalDAV.

## Desired End State

A workflow can pick a task list, then create, get, list, update, complete and delete tasks with Basic Auth or OAuth2. Editing keeps whatever the node does not touch.

## Key Decisions Made

| Decision          | Choice                                                                                        | Why                                                               |
| ----------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Design pattern    | Repository: one module per record type owns the server calls and returns checked results      | Same layout as Deck, News and Files                               |
| Operations        | Task List: Get Many. Task: Create, Get, Get Many, Update, Delete (provisional — PR thread Q1) | Smallest set that automates tasks; matches the Google Tasks shape |
| Triggers          | Not in this change (provisional — PR thread Q2)                                               | The issue names lists and tasks only                              |
| Completing a task | Update → Status, no separate operation                                                        | One way to change a task                                          |
| Shared code       | Move iCalendar and CalDAV helpers to `nodes/shared/`                                          | Tasks must not import from the Calendar node                      |
| Recurring tasks   | Status, Due and Start changes are refused                                                     | A plain edit would complete the whole series                      |
| Get Many output   | One item per task, Return All / Limit                                                         | The envelope is #54's job                                         |

## Scope

**In scope:** the node, picker, Basic Auth and OAuth2, tests, recorded replies, live e2e, README and CHANGELOG.

**Out of scope:** triggers, task list create/delete, subtask editing, moving tasks, categories, alarms, recurrence editing, timezone field, Calendar refactor.

## Architecture / Approach

`NextcloudTasks.node.ts` → `resources/` handlers → `repositories/` → `tasks.client.ts` (CalDAV). `VTODO` rules in `NextcloudTasks/ics/`, on the shared iCalendar parser in `nodes/shared/ics/`.

## Phases at a Glance

| Phase              | What it delivers               | Key risk                                                         |
| ------------------ | ------------------------------ | ---------------------------------------------------------------- |
| 1. Shared helpers  | Code move, no behaviour change | Conflicts with other open Calendar work                          |
| 2. Lists and reads | Node with Get Many and Get     | Recording replies needs the agent to dispatch the `E2E` workflow |
| 3. Writes and docs | Create, Update, Delete, README | `VTODO` status and date rules                                    |

**Prerequisites:** S-01 (done). **Estimated effort:** 3 sessions, one per phase.

## Open Risks & Assumptions

- Nextcloud's default "Personal" calendar accepts `VTODO`. The phase 2 recording confirms it.
- Updates do not use `If-Match`: the last write wins, as in Calendar.
- One manual check: the task looks right in the Tasks web app.

## Success Criteria (Summary)

- The five task operations and the list operation work against a live Nextcloud.
- An update leaves subtask links, alarms and custom properties intact.
- The Calendar node behaves as before.
