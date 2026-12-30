# 006 — The process folder

- **Status:** Adopted
- **Platform / Stack:** Factory skill: Product, QA, Builder, coordinator
- **Supported devices:** universal, not confirmed by the owner
- **Owner:** @iamraafay
- **Created:** 2026-12-30

## Problem

Specs, the list of ideas and QA results each had a different default place, and all QA results shared one page. QA's test cases stayed on the QA machine for good. Someone reading a project's repo couldn't follow a change from the idea to the story to how it was checked.

## Target User

The owner of a project that uses the factory, and any agent that picks the project up later.

## Non-goals

- No separate private repo, keys or extra machine to hide the saved tests.
- No change to the test runners.
- No move of this repo's own `ideas/` folder.
- No forced move for a project that already keeps these files somewhere else.

## Demoable Output

Open a project's `process/` folder, pick a story, and open the results file with the same name.

## What changes

- One `process/` folder holds `IDEAS.md`, `stories/` and `qa-results/`.
- The locked story is committed before building starts.
- Each story gets its own results file. QA saves it, with the test cases, once the story passes.
- The Builder is told not to open `qa-results/` until its story is merged.

## What stays the same

- The owner's approvals, the story debate, and the three-round limit.
- Before a story passes, its tests stay on the QA machine, and the Builder hears only what is wrong, by criterion.

## Acceptance criteria

1. The skill describes the folder and each step from idea to saved results in words.
2. There is a template for the tracker, the story and the results.
3. The role files, flow, playbooks and settings agree with it.
4. A project on an earlier version is told how to move, or how to keep its current places.

## Verification gate

- [x] `npm run check-release` passes
- [x] `npm test` passes in CI

## Process trial

- Process change: Adopted
- Problem the rule fixes: a change couldn't be followed from idea to verified in one place
- Measure that should improve, with a before and after: owner requirement
- Trial stories (the next 1 to 2 stories): none
- Result after 1 to 2 stories: not a Trial
- Adopted, or dropped and why: Adopted. Owner requirement. If the Builder is found working to the saved tests, a lock can be added

## Ship Log Links

- 
