<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Operation Tests Through `execute`

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 3 of 4
- **Date**: 2026-12-30
- **Reviewed**: `suite-operation-tests/p2-review...suite-operation-tests/p3` (54eeaab)
- **Verdict**: NEEDS ATTENTION (as built; F1–F8 are fixed)
- **Findings**: 0 critical, 3 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Architecture | PASS |
| Success Criteria | FAIL |

Design: D1 is MET (no `vi.mock`/`vi.spyOn` in either `NextcloudFiles*/test/*.operations.test.ts`).

## Checks on the phase as built

- `npm test`: 682 passed, 7 skipped. `npm run lint`: 0 errors (5 warnings in `NextcloudNewsTrigger`). `npm run lint:safety`, `npm run build`: pass; no `shared/test` path in `dist/`.
- 3.6: the Files fixtures match the `reply-fixtures` artifact of run 52769884218. That run was on a temporary branch (68efa53), whose `test/e2e` is identical to the phase's.
- 3.7: of 15 injected faults, 14 were caught (the plan's five among them in at least one form), one was not (F1).
- The `#119` case, unskipped, fails with the issue's symptom (`URI malformed`).

## Findings

### F1 — Share update can send an unselected `publicUpload` with every test green

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: nodes/NextcloudFiles/test/NextcloudFiles.operations.test.ts (share update case)
- **Detail**: The plan lists "share update sending unselected fields" as a fault that must fail a test. Both items selected `publicUpload`, so adding `body.publicUpload ??= 'false'` to `resources/share/update.ts` passed.
- **Fix**: Add a third item that selects only `expireDate`.
- **Decision**: FIXED — an unselected `publicUpload`, `expireDate`, `permissions` or `password` now each fails the case.

### F2 — The phase removed the commit SHAs of phases 1 and 2 from Progress

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: context/changes/suite-operation-tests/plan.md, `## Progress`
- **Detail**: 23614a0/54eeaab stripped `— 631ed3b` from rows 1.1–1.8 and `— b1de2b3` from 2.1–2.7.
- **Fix**: Restore them.
- **Decision**: FIXED

### F3 — Two tests the plan did not list were deleted

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: nodes/NextcloudFiles/test/FilesFolder.repository.test.ts
- **Detail**: Plan §4 deletes only FilesShare `deleteShare`. The `listFolder` PROPFIND case and the `createFolder` MKCOL case were deleted too. Both check the request sent, so they are not canned-reply tests.
- **Fix**: Restore both.
- **Decision**: FIXED

### F4 — The share tests hard-code server ids

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudFiles/test/NextcloudFiles.operations.test.ts (share delete case)
- **Detail**: `expect(shareListIds).toEqual([2, 3, 4])`. The plan says tests take ids from the fixture; a re-recording on a used server would fail here.
- **Fix**: Assert three distinct ids.
- **Decision**: FIXED

### F5 — The recorder labels the password verdict without reading it

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: test/e2e/record-replies.e2e.test.ts
- **Detail**: The plan says the recorder writes which case it saw into the fixture header. It wrote `validation: passed`/`failed` whatever the reply said.
- **Fix**: Fail the recording when `data.passed` does not match the label.
- **Decision**: FIXED

### F6 — #119 was not told about its skipped test

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: issue #119
- **Detail**: The plan has each phase comment on the bug issues it touches with the test file and name. Phases 1 and 2 did; phase 3 did not.
- **Fix**: Comment on #119.
- **Decision**: FIXED

### F7 — The folder-scope picker case does not assert its requests

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudFiles/test/NextcloudFiles.operations.test.ts (`getFolders` folder scope)
- **Detail**: Only the request count was checked; the plan asks for every request in order.
- **Fix**: Assert both PROPFINDs.
- **Decision**: FIXED

### F8 — The expected share was built by a copy of `parseShare`

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: nodes/NextcloudFiles/test/NextcloudFiles.operations.test.ts (`expectedShare`)
- **Detail**: The helper repeated the production coercions and key aliases, so a shared mistake would pass (profile Q1).
- **Fix**: Map the recorded field names to the output names directly.
- **Decision**: FIXED
