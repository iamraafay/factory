# Playbook: verify

No work reaches human review until it passes its gate. The gate is defined in the spec, before the worker starts.

## The gate has four layers

1. **Static checks** — types, lint, format, build. Cheap and fast; run first.
2. **Tests** — unit and integration tests, run in CI, not only on the worker's machine.
3. **Holdout scenarios** — end-to-end "given / when / then" checks written from the spec and kept out of the worker's context, so it can't just fit to them.
4. **Live check** — run the real thing (app, CLI, service, page) in a clean environment and capture proof: screenshot, clip, terminal log, or response.

Layers 3 and 4 cover [what the change could affect](../roles/qa.md#which-tests-to-run), not everything. The [nightly full run](../flow.md#the-nightly-full-run) covers the rest.

## Steps

1. [QA](../roles/qa.md) writes scenarios from the locked criteria, before the build starts. Each is one observable behavior.
2. Store them where the worker can't see them in its run (a separate folder, CI-only job, or a private location). The result is visible to everyone; the content isn't.
3. The worker opens a PR, or hands over its branch if the project doesn't use them. CI runs layers 1–3. Without CI, run each with the command in the spec.
4. A verifier (agent or CI job) runs layer 4 and attaches proof to the PR. It covers every [supported kind of device](../roles/qa.md#supported-devices).
5. On failure the report goes back to the worker. It fixes and re-runs. Humans are not pulled in yet.
6. On pass the PR is marked ready, with proof, for human review.
7. Reviewer approves, merges, and the result goes to the [ship log](ship-log.md) if the project keeps one.

## Rules

- **No proof, no merge.** "It works on my VM" is not proof.
- **Flaky checks are bugs.** Fix or delete them; never retry-until-green.
- **Every gate is runnable by one command** that is written in the spec.
- **Scenarios are behavior, not implementation.** They should survive a rewrite.
- **Failures teach.** Any escaped bug goes through [shift-left](shift-left.md).

## Platform examples

To run the holdout scenarios automatically, see [test runners](../test-runners.md).

| Kind | Live check |
|------|------------|
| Web | Headless browser walks the main flow at phone, tablet and computer sizes; screenshots attached |
| Backend/API | Contract tests against a running instance; sample responses logged |
| CLI | Run commands in a clean container; assert output and exit codes |
| Mobile/desktop | Launch in a simulator/emulator for each supported kind of device; capture screenshot or clip |
| AI-native | Fixed eval set with pass thresholds; failing cases listed |

## Done means

All gate items in the spec are checked, proof is linked in the PR or handover, and CI is green if the project has it.
