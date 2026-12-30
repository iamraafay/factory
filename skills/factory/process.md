# The process folder

Every project keeps the record of its work in one folder in its own repository: what was asked for, what was agreed, and how it was checked.

```
process/
  IDEAS.md                  every idea and story, and where each one stands
  stories/
    012-export-to-pdf.md    the story and its acceptance criteria
  qa-results/
    012-export-to-pdf.md    QA's results and test cases for that story
```

| File | Written by | Starts from |
|---|---|---|
| `IDEAS.md`, also called [the tracker](flow.md#the-tracker) | The coordinator | [templates/tracker.md](templates/tracker.md) |
| `stories/NNN-short-name.md` | Product | [templates/story.md](templates/story.md) |
| `qa-results/NNN-short-name.md` | QA | [templates/qa-results.md](templates/qa-results.md) |

A story and its results have the same file name, so one leads to the other. NNN is the next free number. A number is never reused, even if the story is dropped.

A project can keep these files somewhere else, such as a list of ideas it already has. It says so in its [settings](SKILL.md#project-settings).

## From idea to verified

1. **Idea.** The owner mentions something. The coordinator gives it one line in `IDEAS.md` straight away, even if nobody works on it yet.
2. **Story.** When the owner wants to go ahead, Product writes `stories/012-export-to-pdf.md`: the problem, what changes, what stays the same, and numbered acceptance criteria. Each criterion is one thing a user can observe.
3. **Approval.** The owner tries a prototype and approves it. QA then challenges the wording in the [story debate](flow.md#the-story-debate) until no blockers are open.
4. **Lock.** The coordinator commits the final story to the main branch **before any building starts**. From then on, the wording changes only if the owner approves it. The status line can still change.
5. **Build.** The owner says go. The Builder works from the committed story. The branch and the pull request name the story, for example `012-export-to-pdf`.
6. **Verify.** QA tests the build against each criterion, and Product checks that it's what the owner meant. A problem goes back to the Builder in words, by criterion. QA's test cases stay on the QA machine during this step.
7. **Results.** Once QA and Product have both said yes, QA writes `qa-results/012-export-to-pdf.md` and commits it to the story's branch. It has a result for each criterion, every round, and the test cases.
8. **Done.** The owner approves the result, and the story and its results are merged together. The coordinator updates `IDEAS.md`. After the [device sweep](roles/qa.md#two-phases), QA adds that round to the same results file.

## Rules

1. **The story is saved before the build, and the results after it passes.** The story can't be adjusted to fit what was built, and the Builder can't build to fit the tests.
2. **The Builder doesn't open `qa-results/`** from the owner's go until its story is merged. **Proposed:** that includes results from earlier stories, because QA may run those tests again.
3. **Newest round first.** Earlier rounds stay, including the failed ones.
4. **If a story stops before it passes,** QA saves its results without the test cases, because the story may be built later.
5. **If two copies differ, the repository is right.** A page or document made from these files is only for reading.
6. **Nothing private goes in.** Leave out passwords, keys and real people's data, above all in a public repository.
7. **Commits** follow [commit attribution](flow.md#commit-attribution).

Rule 2 is an instruction, not a lock. If the Builder is ever found working to the tests, bring it back to the owner. See [known limit](flow.md#known-limit-and-when-to-revisit-it).
