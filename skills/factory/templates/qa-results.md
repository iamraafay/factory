# NNN — Title: QA results

- **Story:** (link to `../stories/NNN-short-name.md`)
- **Latest result:** passed | stopped before it passed

QA saves this file once the story passes. The Builder doesn't open it until its story is merged.

## Round N — YYYY-MM-DD

Newest round first. Copy this section for each round, and keep the earlier ones.

- **Build tested:** commit, date, and version if it has one
- **CI on that commit:** passed | the project has no CI
- **Compared with:** commit, date, and version if it has one
- **Devices:** (which ones, and whether the owner chose them or the build was treated as universal)
- **Files changed:** since which build, or "first build"
- **Full regression needed after the merge:** no | yes, because ...
- **Verdict:** yes | no

| Criterion | Result | What a user sees, if it failed |
|---|---|---|
| 1 | Works / Not built yet / Real problem / Not fully tested | |

**Bugs found:**

**Run plan:** every case that ran or was skipped, picked from the full plan below and from earlier stories' plans. Name an earlier story's case like `012-3`.

| Cases | Plan | Why |
|---|---|---|
| 1 | Run: unit test / in the product, and on which device | |
| 2 | Skip. Last passed on build ... | |

**Couldn't be tested, and why:**

## Full plan

Leave this section and the run plans out if the story stopped before it passed.

A run never removes a case, and numbers are never reused. A new test is added here first. If a later story changes a rule, write "Replaced by NNN" under Status and keep the case.

| Case | Criterion | Start from | Do | Expect | Where the answer could differ | Status |
|---|---|---|---|---|---|---|
| 1 | 1 | | | | | Current |
