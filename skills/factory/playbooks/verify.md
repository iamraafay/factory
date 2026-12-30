# Playbook: verify

No work reaches human review until it passes its gate. The gate is defined in the spec, before the worker starts.

## The gate has four layers

1. **Static checks** — types, lint, format, build. Cheap and fast; run first.
2. **Tests** — unit and integration tests, run in CI, not only on the worker's machine.
3. **Holdout scenarios** — end-to-end "given / when / then" checks written from the spec and kept out of the worker's context, so it can't just fit to them.
4. **Live check** — run the real thing (app, CLI, service, page) in a clean environment and capture proof: screenshot, clip, terminal log, or response.

Layers 3 and 4 cover [what the change could affect](../roles/qa.md#which-tests-to-run), not everything. The [nightly full run](../flow.md#the-nightly-full-run) covers the rest. During development, QA tests thoroughly on the [primary simulator](../roles/qa.md#two-phases). After the merge, QA runs the full device sweep.

## Steps

1. [QA](../roles/qa.md) writes scenarios from the locked criteria, before the build starts. Each is one observable behavior.
2. Until the story passes, keep them on the QA machine, where the worker can't see them in its run (a separate folder, CI-only job, or a private location). The result is visible to everyone; the content isn't.
3. The worker opens a PR, or hands over its branch if the project doesn't use them. The branch, commits, and pull request follow [commit attribution](../flow.md#commit-attribution). CI runs layers 1–3. Without CI, run each with the command in the spec.
4. A verifier (agent or CI job) runs layer 4 and attaches proof to the PR. During development it tests thoroughly on the primary simulator. QA runs on its own machine, and can run independent cases on several simulators at once.
5. On the first failing test case, QA stops the round right away and hands the failure back to the worker, so the worker can get back to building. It doesn't keep running the remaining cases. The report is safe to share, with no hidden test details. Humans are not pulled in yet.
6. On pass, QA [saves the results and test cases](../roles/qa.md#results) on the branch, and the PR is marked ready, with proof, for human review. The pull request title and body follow [commit attribution](../flow.md#commit-attribution).
7. Before the story is handed to the owner to merge, check the branch against [commit attribution](../flow.md#commit-attribution). If any commit breaks the rule, rewrite it under the owner. Then the reviewer approves, merges, and the result goes to the [ship log](ship-log.md) if the project keeps one. The merge commit follows the same rule.
8. After the merge, QA verifies across the full [device matrix](../roles/qa.md#supported-devices). Device-specific bugs from that sweep are acceptable as follow-ups. The owner decides what ships.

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
| Web | During development, the main flow on the primary browser size. After the merge, phone, tablet and computer sizes; screenshots attached |
| Backend/API | Contract tests against a running instance; sample responses logged |
| CLI | Run commands in a clean container; assert output and exit codes |
| Mobile/desktop | During development, launch thoroughly on the primary simulator or emulator. After the merge, each supported kind of device; capture screenshot or clip |
| AI-native | Fixed eval set with pass thresholds; failing cases listed |

## Done means

All gate items in the spec are checked, proof is linked in the PR or handover, the story's [results file](../process.md) is saved, and CI is green if the project has it.
