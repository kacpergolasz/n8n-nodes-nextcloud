<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Pin-mock fixtures from entity types

- **Plan**: context/changes/pin-mock-fixtures-from-entity-types/plan.md
- **Scope**: Phase 2 of 2 (docs)
- **Date**: 2026-12-20
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 1 warning, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Verification run (node 24, `npm ci`)

- `npm run fixtures:pin`: wrote 8 files, `git status` clean (empty diff; confirms manual item 2.3).
- `prettier --check` on README.md, test/fixtures/pin-data/README.md, plan.md: pass.
- `npm test`: pass (typecheck: no errors).
- `npm run lint`: 0 errors, 5 warnings, all in files this phase did not touch.
- `npm run lint:safety`: pass. `npm run build`: pass.
- Every file/identifier the new README names exists: `factories.ts`, `pinDataTargets`, `factories`, `PinEntities`, `pinData.test.ts`, the `expectTypeOf` assertions and the Deck schema test.

## Findings

### F1 — Paste instructions tell users to paste `{ "json": … }` wrappers, never verified in n8n

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: test/fixtures/pin-data/README.md:30-35
- **Detail**: Step 3 says to paste the whole fixture array of `{ "json": … }` items into the OUTPUT pin JSON editor. As far as I know, n8n's pin-data editor shows and accepts plain item objects (`[{ "id": 1 }]`). The `{ json }` wrapper is the format of the workflow file's `pinData` key. Pasting the wrapped form would likely yield items with a single `json` field. Phase 1 manual item 1.6 (paste into the editor) is still unchecked, so this core flow has never been run, and this phase documents it as fact. I could not check it, because there is no n8n editor in this environment.
- **Fix**: Someone runs 1.6 in the editor, then the README is corrected to match, possibly with an unwrapped output mode or a note. Not changed here, since the right text depends on the result.
- **Decision**: PENDING (open PR thread; listed under Manual checks for Kacper)

### F2 — Root README reformatted well beyond the planned link

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: README.md (about 120 changed lines)
- **Detail**: The plan said "`README.md` (link only)". The diff also runs prettier over the file: table realignment, blank lines after bold headings, and `[X]` changed to `[x]`. Content is unchanged and the link was added, but the diff is noisy.
- **Fix**: None. Reverting would leave the file failing prettier.
- **Decision**: SKIPPED — benign formatting only, the content is unchanged, and the file now passes prettier.
