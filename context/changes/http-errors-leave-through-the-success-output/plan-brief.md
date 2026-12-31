# HTTP errors leave through the error output — Plan Brief

> Full plan: `context/changes/http-errors-leave-through-the-success-output/plan.md`

## What & Why

With **On Error → Continue (using error output)**, an operation that fails with an HTTP status leaves through the success output, so workflows treat failures as successes (#193). We change the failed item so n8n routes it to the error output.

## Starting Point

All four action nodes return `{ error, statusCode }` for a failed item. n8n only treats `json.error` as an error when the other keys are `message` or `details`.

## Desired End State

A failed item is `{ error, details: { statusCode } }` (only `error` when there is no status) and leaves through the error output in Calendar, Deck, Files and News.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Design pattern | none | One shared function is enough for four identical branches |
| Status code location | `details.statusCode` | The issue suggests it and it is a key n8n allows |
| Old `statusCode` field | removed | Keeping it in `json` causes the bug; the issue expects these tests to change |
| Proof of routing | unit tests plus one live n8n test | Only real n8n can prove which output is used |
| Calendar 404 wording | follow-up #196 | The issue calls it separate |

## Scope

**In scope:** the four `continueOnFail` branches, their tests, one e2e test, changelog.

**Out of scope:** #196, #173, error messages, the thrown error path, triggers.

## Architecture / Approach

`catch` in each node's `execute` → shared `errorOutputItem(...)` → n8n routes by the item's keys.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Failed items take the error output | Fix in four nodes with unit and live proof | Live test runs only in GitHub CI |

**Prerequisites:** none. **Effort:** complexity LOW, one session: the same small change in four places.

## Open Risks & Assumptions

- Breaking for workflows that read `$json.statusCode` after a failure; the changelog says so.
- n8n's routing rule was read from its current source; the e2e test runs the pinned n8n image.

## Success Criteria (Summary)

- A failed operation reaches the error output in all four nodes.
- The status code is still available.
