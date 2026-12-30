# 004 — Faster QA rounds, and trials for factory rules

- **Status:** Trial
- **Platform / Stack:** Factory skill: Product, QA, Builder, Ideas and spec process
- **Supported devices:** universal, not confirmed by the owner
- **Owner:** @iamraafay
- **Created:** 2026-12-29
- **Process change:** Trial
- **Measure:** a QA round goes from about 3 hours to under 1 hour
- **Trial stories:** the next 1 to 2 stories

## Problem

One QA pass took about 3 hours. QA tested every supported device on every build round, held failures until the full pass ended, and the Builder waited. The factory also had no gate on new rules, so a slow run could keep adding process in the middle of a story.

## Target User

The owner running the factory on a real app, and the coordinator, QA and Builder agents that follow the skill.

## Non-goals

- No change to the hidden-test runners in this trial.
- No rewrite of Product, QA or Builder into one agent.
- No merge of this factory change without the owner's approval.
- Device-specific bugs found after the merge stay follow-ups. This trial does not pull the full device matrix back into every build round.

## Demoable Output

On the next story, a QA round finishes in under 1 hour: one primary simulator during development, a stop at the first failing test case, and the Builder back at work. After the merge, QA sweeps the full device matrix and files device-specific bugs as follow-ups.

## The Trial rules

> **Changed in v0.7.1:** [focused QA runs](007-focused-qa-runs.md) replaced rules 2 and 5. There is no device sweep after every merge. Rules 1, 3 and 4 are still on Trial.

Follow these for the next 1 to 2 stories. Details live in [flow.md](../skills/factory/flow.md#first-trial-faster-qa-rounds) and [qa.md](../skills/factory/roles/qa.md).

1. Builder, QA and Product each run on their own dedicated machine. For iOS, each gets its own cloud Mac. Roles never share a machine or a simulator. Hidden tests live only on the QA machine.
2. While a story is being developed, QA tests thoroughly on one primary device or simulator only. After the story is handed off and merged, QA verifies across the full device matrix and raises device-specific bugs as follow-ups.
3. On the first failing test case, QA stops the round right away and hands the failure back to the Builder, so the Builder can get back to building. It doesn't keep running the remaining cases.
4. On its own machine, QA runs independent test cases or devices on several simulators at once. Start with 2 to 3, and adjust if boots or screenshots hang.
5. After a QA no, the re-check covers only what changed and what those changes touch. Full passes are for a story's first build and the post-merge device sweep.

Existing rules stay: Product and QA both must say yes, a story gets three rounds before it returns to the owner, and the owner decides what ships.

## Changing the factory

These guardrails are how later rules get in. They are not themselves on Trial.

1. Every new rule or process change states the problem it fixes and the measure that should improve.
2. A new rule starts as Trial for the next 1 to 2 stories. It becomes Adopted only if the measure actually improved. Otherwise it is dropped, with a note saying why.
3. At most 1 to 2 process changes per story, so the process isn't rewritten mid-build.
4. Once a month, review all rules, merge overlapping ones, and remove any that weren't followed or didn't help.

## Verification Gate / Holdout Scenarios

- [ ] The skill files mark the five QA rules as Trial, with the problem and the measure
- [ ] The Ideas and spec process requires a problem, a measure, a Trial, at most 1 to 2 process changes per story, and a monthly prune
- [ ] `npm run check-release` passes
- [ ] After 1 to 2 stories, record whether a QA round was under 1 hour, then Adopt or drop with a note

## Process trial

- Problem the rule fixes: QA rounds of about 3 hours, and process growing from on-the-fly changes
- Measure that should improve: a QA round goes from about 3 hours to under 1 hour
- Result after 1 to 2 stories:
- Adopted, or dropped and why:

## Ship Log Links

- 
