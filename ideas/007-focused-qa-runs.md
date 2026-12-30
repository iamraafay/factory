# 007 — Focused QA runs

- **Status:** Trial
- **Platform / Stack:** Factory skill: QA, Builder, coordinator
- **Supported devices:** universal, not confirmed by the owner
- **Owner:** @iamraafay
- **Created:** 2026-12-30

## Problem

QA runs far more than a change could affect. With the [first Trial](004-faster-qa-rounds-and-process-trials.md) in place, a story's first round still took over 2 hours. A time limit would only say when to stop, not what matters. And if QA tests less on each build, something has to keep the complete set of tests for a full regression, and show what was skipped.

## Target User

The owner, who waits for each round and has to trust what QA skipped, and the QA agent.

## Non-goals

- No time limit on a run.
- No fewer cases in the full plan. Runs pick from it and never shorten it.
- No change to the test runners or the nightly script.
- No full regression on a pull request.

## Demoable Output

Open a story's results file and see which cases ran on a build, which were skipped, why, and the last build each skipped case passed on.

## What changes

- QA writes a full plan for each story, with numbered cases, before the build. It stays intact. A case is only ever marked as replaced, by a later story that changes its rule.
- For each build, QA writes a run plan. It picks cases by number after asking whether the change could have broken each one, what the cheapest way to prove it is, and where the answer could be different.
- Every skip has a reason and the last build the case passed on.
- A full regression runs every case on every supported device, before every release and after a merge that touches the core code or whose effect QA couldn't tell. It records wrong skips.
- These replace the device sweep after every merge, and the first Trial's two QA phases and scoped re-checks.
- The nightly full run is optional, and doesn't count as a full regression.

## What stays the same

- QA stops a build round on the first failing case, and a story gets three rounds.
- Test cases stay on the QA machine until the story passes, and the Builder hears only what is wrong, by criterion.
- The owner decides what ships.

## Acceptance criteria

1. The QA role says how to write a full plan and a run plan, and when to run a full regression.
2. The results template has a place for the full plan, the run plan and each skip's reason and last passing build.
3. The role files, flow, playbooks, templates and settings agree with it, with no second set of rules.
4. No rule limits a run by time.
5. A project on an earlier version is told how to get full plans for its older stories.

## Verification gate

- [x] `npm run check-release` passes
- [ ] `npm test` passes in CI

## Process trial

- Process change: Trial
- Problem the rule fixes: QA tests far more than a change could affect
- Measure that should improve, with a before and after: runs on builds go from every case to only the affected ones, and the next full regression finds no wrong skips
- Trial stories (the next 1 to 2 stories):
- Result after 1 to 2 stories:
- Adopted, or dropped and why:

The two moments for a full regression are Agreed, not on Trial.

## Ship Log Links

- 
