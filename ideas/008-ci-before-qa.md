# 008 — CI before QA

- **Status:** Trial
- **Platform / Stack:** Factory skill: Builder, QA, Product, coordinator
- **Supported devices:** universal, not confirmed by the owner
- **Owner:** @iamraafay
- **Created:** 2026-12-31

## Problem

A finished feature is protected only when someone remembers to run its tests, so a later change can break it unnoticed. The factory mentions CI, but doesn't say when it runs, who fixes a failure, or what stops the Builder from changing a test to make it pass. Simulators also get left running after an agent is done, or made again for each story.

## Target User

The owner of a project with several finished features, and the Builder and QA agents working on the next one.

## Non-goals

- No shared line for simulators, and no automatic time limits. They wait for [Hallkeeper](https://github.com/iamraafay/hallkeeper).
- No sharing one Mac between the roles. Each role keeps its own machine for now.
- No full regression on a pull request, and no extra CI run before a release. QA's full regression covers that.
- No ready-made CI template in this change.

## Demoable Output

Push a change that breaks a finished screen. CI fails, the Builder gets the before and after pictures and fixes the code, and QA starts only once CI is green.

## What changes

- CI runs the unit and screenshot tests on every push to a story's branch. Every failure goes to the Builder.
- QA and Product start only once CI is green. The owner approves after both say yes, as before.
- The Builder can't change a locked test or an approved screenshot without the owner's yes.
- After three failed fixes, the Builder stops and the owner decides.
- Private Apple apps run CI on the owner's Mac. Everything else runs on GitHub.
- CI has its own simulator. Every agent gives its simulators back when it's done, the Builder before it commits. None are ever deleted.

## What stays the same

- A full regression runs before every release, and after a merge that touches the core code or whose effect QA couldn't tell.
- A story gets three build rounds with QA and Product.
- Hidden tests stay on the QA machine until the story passes.
- Each role has its own machine.

## Acceptance criteria

1. The flow says what CI runs, where, who gets a failure, and when QA and Product start.
2. The Builder's file has every rule the Builder needs, because it reads only that file.
3. Nothing in the skill still sends a build to QA before CI is green.
4. The rules say who uses which simulator, when it's given back, and that none are deleted.
5. A project on an earlier version is told how to add CI.

## Verification gate

- [x] `npm run check-release` passes
- [ ] `npm test` passes in CI

## Process trial

- Process change: Trial
- Problem the rule fixes: finished features break unnoticed, and QA spends time on builds a script could have turned away
- Measure that should improve, with a before and after: builds that reach QA without passing CI go from any of them to none, and neither QA nor the next full regression finds a break that a locked test or approved screenshot should have caught
- Trial stories (the next 1 to 2 stories that start building):
- Result after 1 to 2 stories:
- Adopted, or dropped and why:

## Ship Log Links

- 
