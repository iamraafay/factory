# Playbook: spec (first mile)

Turn a raw idea into a brief an agent can execute without asking questions.

## Input

A one-line pitch from an issue, a voice note, or a message. Messy is fine.

## Steps

1. **Copy the template.** [`templates/idea.md`](../templates/idea.md) → `ideas/NNN-short-name.md`, or wherever the [project settings](../SKILL.md#project-settings) say. NNN is the next free number.
2. **Write the problem first.** One paragraph: who hurts, how often, what they do today. If you can't, the idea isn't ready. Leave it as `idea` in the [tracker](../flow.md#the-tracker) and stop. If you can, its status is now `drafting`.
3. **Name the user.** One specific first user, not "everyone".
4. **List non-goals.** At least three. This is the cheapest way to cut scope.
5. **Define the demo.** What would you show someone in 15–30 seconds? Work backward from it. If the demo is boring, shrink or change the idea.
6. **Write the gate.** Exact checks that must pass before merge. See [verify.md](verify.md). A spec without a gate is not done.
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
- Give each worker only what it needs. Keep holdout scenarios out of its context.
- Prefer a short brief with sharp checks over a long brief with vague goals.

## Status flow

`idea` → `drafting` → `needs approval` → `locked` → `building` → `testing` → `merged` → `released`, or `parked` or `dropped`, with a reason in the file.

The tracker uses the same ones. [Statuses](../flow.md#statuses) says what each one means. The coordinator changes both together.

## Anti-patterns

- Specs that describe the solution but not the problem.
- "Make it good" as a requirement.
- Starting to build while the demo is undefined.
- Letting one idea grow into three. Open new issues instead.
