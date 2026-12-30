<!-- TECH-REVIEW-REPORT -->
# Technical Review: Operation Tests Through `execute`

- **Plan**: context/changes/suite-operation-tests/plan.md
- **Scope**: Phase 3 of 4, `suite-operation-tests/p2-review...suite-operation-tests/p3-review` (8175d00)
- **Date**: 2026-12-30
- **Verdict**: REJECTED (as built; F1–F7 are fixed, F8 and F9 are deferred)
- **Findings**: 1 critical, 7 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Security | WARNING |
| Tests | FAIL |
| Correctness | WARNING |
| Conventions | PASS |

Change checks: `Change checks: OK` on the phase PR #179 (5fa86ac..54eeaab) and on the review PR #180 (54eeaab..8175d00). No `LOOK` lines.

No CRITICAL or new security finding: the fixtures hold no token, cookie, password or share URL, and the phase changes no production code, package or workflow. The CRITICAL finding is a test gap; the quoted production lines are correct today.

## Findings

### F1 — A refused operation could report success with every test green

- **Severity**: ❌ CRITICAL
- **Impact**: 🔎 MEDIUM — one table-driven test over every operation
- **Dimension**: Tests
- **Location**: nodes/NextcloudFiles/resources/file/delete.ts:15 (`unwrapResult(await deleteFile(...))`), and the same call in the other operations
- **Detail**: No operation test queued a failing reply. With `unwrapResult` ignoring failures, a 403 on delete would output `deleted: true`. Share delete ignoring a failed OCS envelope also survived, as did dropping `statusCode` from the `continueOnFail` item.
- **Fix**: One case per operation with a 403 (HTTP error for WebDAV, failed envelope for shares), asserting the thrown `NodeApiError` and the `continueOnFail` item.
- **Decision**: FIXED

### F2 — Share update's password rejection and share id validation were untested

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFiles/resources/share/update.ts:120 and :79, delete.ts:17
- **Detail**: Disabling the rejection, or replacing `parsePositiveInt` with `Number`, left every test green.
- **Fix**: A rejected-password update case, and `''`, `abc`, `0` ids that must send nothing.
- **Decision**: FIXED

### F3 — Path encoding was not tested with URL-significant characters

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFiles/shared/filesPaths.ts:46
- **Detail**: `encodeURI` in place of `encodeURIComponent` survived, so `#` or `?` in a name could point a move or delete at another resource.
- **Fix**: A move with `#`, `?`, `&` and `%` in the path and destination.
- **Decision**: FIXED

### F4 — Picker filter, paging, scope and errors were untested

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFiles/listSearch/getFolders.ts:43-58, nodes/NextcloudFilesTrigger/listSearch/getFolders.ts:18-54
- **Detail**: The trigger's picker had no test. Dropping the filter, forcing offset 0, listing files as folders and returning an empty result on error all survived.
- **Fix**: `runListSearch` cases for each.
- **Decision**: FIXED

### F5 — Two trigger state rules were unprotected

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFilesTrigger/pollDirectory.ts:234 and :242
- **Detail**: A manual "Test step" advancing the snapshot, and a failed first listing being ignored, both survived.
- **Fix**: A manual-poll case and a refused first and later listing.
- **Decision**: FIXED

### F6 — The recorder could save fixtures after a failed setup call

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Correctness
- **Location**: test/e2e/record-replies.e2e.test.ts (`cleanOcsShares`, the `notes.txt` and `Percent` writes)
- **Detail**: A failed share listing was read as "nothing to clean", and three setup writes were not status-checked.
- **Fix**: Throw with the status and body.
- **Decision**: FIXED. The recorder needs Docker and was not run after this edit; it is type-checked and linted only.

### F7 — Empty share list and filter normalisation were untested

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Tests
- **Location**: nodes/NextcloudFiles/resources/share/getAll.ts:26 and :31
- **Detail**: Removing the `{empty: true}` item or the path normalisation survived.
- **Fix**: One case covering both (profile Q2).
- **Decision**: FIXED

### F8 — Double decoding can turn a file name into another file's path

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — production fix, planned under #119
- **Dimension**: Security
- **Location**: nodes/NextcloudFiles/shared/filesPaths.ts:78 and :86
- **Detail**: Existing code. A file named `Documents%2Fpayroll.pdf` is reported as `/Documents/payroll.pdf`, so a later step could act on a different file.
- **Fix**: Decode each segment exactly once.
- **Decision**: DEFERRED to #119 (profile S2: production code is outside this change); the `%2F` case is added there.

### F9 — `etag` is returned with undecoded XML entities

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — saved trigger snapshots hold the raw value
- **Dimension**: Correctness
- **Location**: nodes/NextcloudFiles/repositories/FilesFolder.repository.ts:44-46
- **Detail**: Existing code. The output is the literal `&quot;…&quot;`, and the new tests assert it.
- **Fix**: Decode the text, keeping saved snapshots from reporting every file as updated.
- **Decision**: DEFERRED to #184 (profile S2); the test says it records current behaviour.

## Not fixed, not listed above

- The expected-listing helpers in the operation tests parse the XML much like the parser does. Skipped: the plan has expectations come from the fixture.
- The recorder wipes admin's files and shares. Skipped: it runs only on the throwaway e2e stack, as Deck and News recording do.

## Verification of the fixes

Sixteen faults were injected one at a time into a scratch copy (the ones behind F1–F5 and F7); all were caught.
