# factory

Building an AI software engineering factory in public.

The goal is a repeatable, high-trust loop for shipping software with agents: **one standing coordinator**, **isolated cloud workers on demand**, **hard verification gates before merge**, and **daily demoable output**. Any platform: web, backend, mobile, CLI, AI-native.

Everything here is public: the specs, the playbooks, the ship log. Private product code and credentials live elsewhere.

## The loop

```mermaid
flowchart LR
    A["Intake & Spec"] --> B["Isolated Cloud Workers"]
    B --> C["Verification Gate"]
    C --> D["Shift-Left"]
    D --> E["Ship Log & Demo"]
    E --> A
    D -. "corrections become checks" .-> C
```

1. **Intake & Spec** — a raw idea becomes a tight, agent-ready brief. See [skills/factory/playbooks/spec.md](skills/factory/playbooks/spec.md).
2. **Isolated Cloud Workers** — each task runs in its own VM or worktree so runs never collide. Builder, QA and Product each run on their own dedicated machine. For iOS, that is their own cloud Mac. Roles never share a machine or a simulator. Hidden tests stay on the QA machine until the story passes. The coordinator owns the plan, not the code.
3. **Verification Gate** — tests, CI, holdout scenarios, and live checks must pass before human review. See [skills/factory/playbooks/verify.md](skills/factory/playbooks/verify.md).
4. **Shift-Left** — every correction to an agent is encoded as a type, lint, CI check, or verification skill. See [skills/factory/playbooks/shift-left.md](skills/factory/playbooks/shift-left.md).
5. **Ship Log & Demo** — merged, verified work becomes a dated entry and an X-ready demo. See [skills/factory/playbooks/ship-log.md](skills/factory/playbooks/ship-log.md).

Three separate agents run the loop: Product, QA and Builder, each on its own machine. Who hands what to whom, and where the owner approves, is in [skills/factory/flow.md](skills/factory/flow.md). QA writes a full test plan for each story. For each build it runs only the cases the change could affect, gives a reason for everything it skips, and stops the round on the first failing test case. CI runs the unit and screenshot tests first, and sends any failure back to the Builder before QA sees the build. A full regression runs every case before each release, and after a merge that touches the core code or whose effect QA can't tell.

Rule zero: fix the loop before you automate it. Autonomous triggers come only after the loop has verified its own output on 1–2 real projects.

## The process folder

Each project that uses the factory keeps its ideas, stories and QA results in its own repo:

```
process/
  IDEAS.md                  every idea and story, and where each one stands
  stories/
    012-export-to-pdf.md    the story and its acceptance criteria
  qa-results/
    012-export-to-pdf.md    QA's full test plan for that story, and every run
    full-regression-2027-01-15.md    a full regression, across all stories
```

The story is committed before building starts. QA's results and test plans are saved after it passes. [The process folder](skills/factory/process.md) explains each step, from idea to verified.

## Use it in your project

The factory comes as an agent skill, for any kind of software and any coding agent that supports skills. In your project, run:

```bash
npx skills add iamraafay/factory@v0.7.2
```

Commit the files it adds, then tell your agent: "Use the factory for this story." Agents without skill support can read the same files, starting with `SKILL.md`.

- **To update,** run the command again with the new [version](https://github.com/iamraafay/factory/releases), then review and commit the change. Your project stays on its version until you do.
- **To change a default,** such as where stories go, add a "Factory settings" section to your agent instructions. The [settings](skills/factory/SKILL.md#project-settings) are listed in the skill.
- **To run hidden tests automatically,** add a [test runner](skills/factory/test-runners.md). This is optional. There is one for websites, web APIs and command-line tools, and one for iPhone and iPad apps.

## Repo layout

```
.
├── README.md
├── LICENSE
├── ideas/
│   ├── 000-factory-v0.md     # the factory itself
│   ├── 001-holdout-verify-runner.md        # holdout acceptance gate for agent PRs
│   ├── 002-holdout-verify-runner-swift.md  # Swift & iOS Simulator holdout gate
│   ├── 003-selective-holdouts-and-sealed-launch.md  # selective holdout runs + DEBUG sealed launch states
│   ├── 004-faster-qa-rounds-and-process-trials.md  # Trial: faster QA rounds, and a gate on new factory rules
│   ├── 005-commit-attribution.md  # commits name only the project owner
│   ├── 006-process-folder.md  # ideas, stories and QA results in one folder
│   ├── 007-focused-qa-runs.md  # Trial: a full test plan per story, and a run plan per build
│   ├── 008-ci-before-qa.md    # Trial: unit and screenshot tests pass before QA starts
│   └── 009-simulators-from-hallkeeper.md  # agents never create simulators, and ask Hallkeeper for one
├── runner/                   # Holdout Verify Runner CLI + GitHub Action (HTTP/CLI)
├── runner-ios/               # Holdout Verify Runner for Swift & iOS Simulator (XCUITest)
├── docs/
│   ├── holdout-secrets.md    # hidden holdout scenarios as an encrypted Actions secret
│   └── holdout-ios.md        # hidden iOS XCUITest scenarios on macOS Simulator CI
├── examples/                 # sample HTTP/CLI targets + public demo fixtures
├── scripts/
│   ├── demo.mjs              # one-command cheat-vs-real demo
│   ├── check-release.mjs     # one version everywhere, and a skill that works on its own
│   └── full-run-due.test.mjs # tests for the nightly check
├── announcements/
│   └── 001-factory-journey-begins.md  # draft X thread (unposted until approved)
├── skills/factory/           # the skill a project installs
│   ├── SKILL.md              # where an agent starts, and the project settings
│   ├── process.md            # the process folder, from idea to saved QA results
│   ├── flow.md               # who hands what to whom, and where the owner approves
│   ├── test-runners.md       # how to add a runner to a project, and the optional nightly full run
│   ├── scripts/              # decides whether a nightly full run is due
│   ├── roles/                # Product, QA, Builder
│   ├── playbooks/            # spec, verify, shift-left, ship log
│   └── templates/            # the tracker, a story, its QA results, and a full regression
├── shiplog/
│   └── YYYY-MM-DD.md         # dated build-in-public entries
└── .github/
    ├── ISSUE_TEMPLATE/idea.yml
    └── workflows/            # CI + example holdout-verify gate
```

Holdout Verify Runner docs: [runner/README.md](runner/README.md). Demo: `npm run demo`.

### Hidden holdout scenarios as an Actions secret

The hidden scenarios for the sample targets live in the `HOLDOUT_SCENARIOS_B64`
repository secret, not in git and not in a separate private repo. Pack your
scenarios outside the checkout and upload them:

```bash
tar -czf /tmp/holdout-bundle.tgz -C ~/holdout-scenarios http cli
base64 -w0 /tmp/holdout-bundle.tgz | gh secret set HOLDOUT_SCENARIOS_B64 -R iamraafay/factory
```

The `Holdout Verify` workflow runs on pull requests, pushes to `main`, and manual
dispatch. It decodes the secret into a private temp directory, runs the `http/`
bundle against `examples/tasks-api` and the `cli/` bundle against
`examples/tasks-cli`, deletes the files afterwards, and reports only observable
pass/fail results. Full steps: [docs/holdout-secrets.md](docs/holdout-secrets.md).

## Active projects

| # | Project | Status | Notes |
|---|---------|--------|-------|
| 000 | [factory-v0](ideas/000-factory-v0.md) | Building | This repo: the loop, playbooks, and ship log |
| 001 | [holdout-verify-runner](ideas/001-holdout-verify-runner.md) | Building | CLI + GitHub Action: hidden black-box acceptance scenarios agents can't read or game. The quality gate for every other project |
| 002 | [holdout-verify-runner-swift](ideas/002-holdout-verify-runner-swift.md) | Released (v0.1) | Swift & iOS adaptation: encrypted external XCUITest holdouts running black-box on macOS Simulator CI (`runner-ios/`) |
| 003 | [selective-holdouts-and-sealed-launch](ideas/003-selective-holdouts-and-sealed-launch.md) | Released (v0.3.0) | Faster iOS iteration: `featureMap` runs only the hidden Simulator scenarios a change touches, and DEBUG-only `sealedLaunchStates` jump black-box UI tests straight to states like game-over |
| 004 | [faster-qa-rounds-and-process-trials](ideas/004-faster-qa-rounds-and-process-trials.md) | Trial | First Trial: dedicated machines, stop at the first failure, parallel simulators. 007 replaced its two QA phases and scoped re-checks. Measure: a QA round from about 3 hours to under 1 hour. New factory rules start as Trial |
| 005 | [commit-attribution](ideas/005-commit-attribution.md) | Adopted | Hygiene rule, owner requirement. Every commit, merge, tag, and pull request is attributed only to the project owner |
| 006 | [process-folder](ideas/006-process-folder.md) | Adopted | Owner requirement. Every project keeps its ideas, stories and QA results in one `process/` folder in its own repo |
| 007 | [focused-qa-runs](ideas/007-focused-qa-runs.md) | Trial | Second Trial: a full test plan for each story that stays intact, and a run plan for each build with a reason for every skip. Full regressions before every release and after core changes. Measure: fewer cases run on builds, and no wrong skips |
| 008 | [ci-before-qa](ideas/008-ci-before-qa.md) | Trial | Third Trial: unit and screenshot tests on every push, and any failure goes to the Builder before QA starts. CI has its own simulator, and none are deleted. Measure: QA starts only on builds that passed CI, and nobody later finds a break a locked test should have caught |
| 009 | [simulators-from-hallkeeper](ideas/009-simulators-from-hallkeeper.md) | Adopted | Owner requirement. Agents never create simulators, in any project. They ask Hallkeeper for one, and until it can hand them out, use only the ones the owner has allowed |
| — | [apple-craft-skills](https://github.com/iamraafay/apple-craft-skills) | Released | First public open-source skill pack: 4 Apple-native agent skills. Install: `npx skills add iamraafay/apple-craft-skills` |

Have an idea? Open an issue with the **New Idea** form.

## Releasing a version

1. Set the new number everywhere the release check looks. `npm run check-release` lists any place that was missed.
2. Merge to `main`, then tag that commit `vX.Y.Z` and publish a GitHub release with what changed. The merge commit and the tag follow [commit attribution](skills/factory/flow.md#commit-attribution).

## Inspirations

- [StrongDM Software Factory](https://factory.strongdm.ai/) — specs plus holdout scenarios drive agents until every scenario passes.
- [Stripe Minions](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents) — unattended one-shot agents in isolated devboxes, from message to CI-passing PR.
- [Factory.ai](https://factory.ai/product/software-factory) — triage, execute, review, ship as a product loop.
- [Cognition Multi-Devin](https://cognition.ai/blog/devin-can-now-manage-devins) — a coordinator splits work across child agents.
- [OpenAI Harness Engineering](https://openai.com/index/harness-engineering/) — humans steer, agents execute; the repo is the system of record.
- [Anthropic: Building Effective Agents](https://www.anthropic.com/engineering/building-effective-agents) — start simple; know when a workflow beats an agent.
- [@poteto](https://x.com/poteto)'s `pstack` — "fix the loop before you automate it" and "shift left".

## License

[MIT](LICENSE) © 2026 Mohammad Abdurraafay
