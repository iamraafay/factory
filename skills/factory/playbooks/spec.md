# Playbook: spec (first mile)

Turn a raw idea into a brief an agent can execute without asking questions.

## Input

A one-line pitch from an issue, a voice note, or a message. Messy is fine.

## Steps

1. **Copy the template.** [`templates/story.md`](../templates/story.md) → `process/stories/NNN-short-name.md`, or wherever the [project settings](../SKILL.md#project-settings) say. NNN is the next free number.
2. **Write the problem first.** One paragraph: who hurts, how often, what they do today. If you can't, the idea isn't ready. Leave it as `idea` in the [tracker](../flow.md#the-tracker) and stop. If you can, its status is now `drafting`.
3. **Name the user.** One specific first user, not "everyone".
4. **List non-goals.** At least three. This is the cheapest way to cut scope.
5. **Define the demo.** What would you show someone in 15–30 seconds? Work backward from it. If the demo is boring, shrink or change the idea.
6. **Write what changes, what stays the same, and the acceptance criteria.** Number the criteria. Each one is something a user can observe. Then **write the gate:** exact checks that must pass before merge. See [verify.md](verify.md). A spec without a gate is not done.
7. **Pick the stack.** Prefer what the worker can run and verify in a clean VM. Any platform is fine if it can be checked. Fill in the supported devices too: list them from the project settings or the owner. If neither says, write "universal, not confirmed by the owner".
8. **Link the issue and hand the brief to the coordinator,** which sets the status to `needs approval` once the owner has a prototype to look at.

## A brief is agent-ready when

- A worker can start with no clarifying questions.
- "Done" is defined by checks, not by opinion.
- The first slice fits in one PR.
- Secrets and private context are not required in the spec.

## Coordinator rules

- [Product](../roles/product.md) writes the brief, the coordinator owns the plan, and the [Builder](../roles/builder.md) owns the code.
- One spec per worker. Split big specs into slices that can run in parallel without touching the same files.
- Give each worker only what it needs. Keep holdout scenarios out of its context. Each role runs on its own machine. Hidden tests stay on the QA machine until the story passes.
- Prefer a short brief with sharp checks over a long brief with vague goals.

## Status flow

`idea` → `drafting` → `needs approval` → `locked` → `building` → `testing` → `merged` → `released`, or `parked` or `dropped`, with a reason in the file.

The tracker uses the same ones. [Statuses](../flow.md#statuses) says what each one means. The coordinator changes both together. A factory rule or process change uses `Trial`, then `Adopted` or `dropped`. A hygiene rule the owner requires is recorded as `Adopted`, with the reason `owner requirement`. See [changing the factory](#changing-the-factory). If you commit the spec, follow [commit attribution](../flow.md#commit-attribution).

## Changing the factory

A change to a factory rule or to this process is itself an idea. Write it with this playbook and [templates/story.md](../templates/story.md), including its Process trial section. Don't add a rule on the fly from a chat or a single run.

1. **State the problem it fixes,** and **the measure that should improve.** For example: a QA round goes from about 3 hours to under 1 hour. A process idea without both isn't ready.
2. **Start it as Trial** for the next 1 to 2 stories. Record Trial in the spec and the tracker. Agents follow a Trial rule during those stories.
3. **Adopt it only if the measure actually improved.** Otherwise drop it, with a note saying why. Record Adopted or dropped in the spec, the tracker and Decisions.
4. **A hygiene rule the owner requires** is recorded as **Adopted**, with the reason `owner requirement`. It skips Trial.
5. **At most 1 to 2 process changes per story,** so the process isn't rewritten mid-build. If a story is already `building` or `testing`, wait until that story is done, unless the owner says otherwise.
6. **Once a month, prune.** Review all rules, merge overlapping ones, and remove any that weren't followed or didn't help. Record what was merged or removed, and why.

The first Trial is the [faster QA rounds](../flow.md#first-trial-faster-qa-rounds): dedicated machines, stopping at the first failure, and parallel simulators. Measure: a QA round goes from about 3 hours to under 1 hour. The second is [focused QA runs](../flow.md#second-trial-focused-qa-runs): a full test plan for each story, and a run plan for each build. Measure: fewer cases run on builds, and no wrong skips found by the next full regression. The third is [CI before QA](../flow.md#third-trial-ci-before-qa): unit and screenshot tests on every push, before QA sees the build. Measure: QA starts only on builds that passed CI, and nobody later finds a break that a locked test should have caught.

## Anti-patterns

- Specs that describe the solution but not the problem.
- "Make it good" as a requirement.
- Starting to build while the demo is undefined.
- Letting one idea grow into three. Open new issues instead.
- Adding a factory rule without a problem, a measure, and a Trial, unless it is a hygiene rule the owner requires.
