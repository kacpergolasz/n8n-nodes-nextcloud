---
change_id: ics-date-time-correctness-ics-date-duration-value
title: ICS date/time correctness · ICS date/duration value class
status: archived
created: 2026-12-23
updated: 2026-12-30
archived_at: 2026-12-30T11:05:10Z
---

## Notes

Feature issue: #59 — [Calendar] ICS date/time correctness · ICS date/duration value class
(https://github.com/kacpergolasz/n8n-nodes-nextcloud/issues/59)

From roadmap **Investigations**: ICS DATE / DATE-TIME / DURATION rules (RFC 5545 exclusive
DTEND, all-day vs timed, DURATION vs DTEND, TZID floating) are scattered across `ics/dates.ts`,
`patchEvent.ts`, and GenericFunctions helpers as free functions with easy-to-miss edge cases.
Introduce a dedicated class (or small type + methods) for ICS date and duration values — parse,
normalize, add days, convert all-day ↔ timed, enforce exclusive end — and migrate Calendar
patch/build paths onto it.
