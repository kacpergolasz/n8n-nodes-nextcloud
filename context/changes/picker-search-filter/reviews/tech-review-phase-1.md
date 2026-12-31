<!-- TECH-REVIEW-REPORT -->
# Technical Review: Picker search filter

- **Plan**: context/changes/picker-search-filter/plan.md
- **Scope**: Phase 1 of 1 (`picker-search-filter/plan...p1-review`)
- **Date**: 2026-12-31
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning (fixed), 0 observations

## Verdicts

Verdicts describe the branch as reviewed; F1 is fixed on it.

| Dimension | Verdict |
|-----------|---------|
| Security | PASS |
| Tests | PASS |
| Correctness | WARNING |
| Conventions | PASS |

## Checked

- Change checks: OK on #208 and on #209 before this review, with no `LOOK` lines.
- `LOOK` after the Calendar fix, on #209: the News and News Trigger test files also pass on the old code. Expected. They only strengthen the folder-plus-text cases (ae87214), and the News code they cover is the same as on #208. Mutations that ignore the folder do fail them. The new Calendar test fails on the old code.
- Security: the typed text is only compared with names already loaded. It reaches no URL, body, log or regular expression. Error handling and secret scrubbing are unchanged.
- Tests: in a copy of the code, mutations of the matching rule, of passing the text on in each of the seven pickers and of the folder narrowing were all caught.
- Correctness: the method signature matches how n8n calls it, all seven pickers are `searchable`, and none paginates.

## Findings

### F1 — Calendar names with XML entities cannot be found by typing them

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: nodes/NextcloudCalendar/GenericFunctions.ts:166
- **Detail**: `parseCalendarsFromXml` kept the display name XML-encoded, so a calendar `R&D` was listed as `R&amp;D`. The encoded listing is older; with filtering, typing `R&D` also returned nothing.
- **Fix**: Decode the display name with the existing `decodeXmlText`.
- **Decision**: FIXED (1cfedc3). The new test returned no results before the fix.
