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

1. **Intake & Spec** — a raw idea becomes a tight, agent-ready brief. See [playbooks/spec.md](playbooks/spec.md).
2. **Isolated Cloud Workers** — each task runs in its own VM or worktree so runs never collide. The coordinator owns the plan, not the code.
3. **Verification Gate** — tests, CI, holdout scenarios, and live checks must pass before human review. See [playbooks/verify.md](playbooks/verify.md).
4. **Shift-Left** — every correction to an agent is encoded as a type, lint, CI check, or verification skill. See [playbooks/shift-left.md](playbooks/shift-left.md).
5. **Ship Log & Demo** — merged, verified work becomes a dated entry and an X-ready demo. See [playbooks/ship-log.md](playbooks/ship-log.md).

Three separate agents run the loop: Product, QA and Builder. Who hands what to whom, and where the owner approves, is in [roles/README.md](roles/README.md).

Rule zero: fix the loop before you automate it. Autonomous triggers come only after the loop has verified its own output on 1–2 real projects.

## Repo layout

```
.
├── README.md
├── LICENSE
├── ideas/
│   ├── _TEMPLATE.md          # spec template for every idea
│   ├── 000-factory-v0.md     # the factory itself
│   ├── 001-holdout-verify-runner.md        # holdout acceptance gate for agent PRs
│   ├── 002-holdout-verify-runner-swift.md  # Swift & iOS Simulator holdout gate
│   └── 003-selective-holdouts-and-sealed-launch.md  # selective holdout runs + DEBUG sealed launch states
├── runner/                   # Holdout Verify Runner CLI + GitHub Action (HTTP/CLI)
├── runner-ios/               # Holdout Verify Runner for Swift & iOS Simulator (XCUITest)
├── docs/
│   ├── holdout-secrets.md    # hidden holdout scenarios as an encrypted Actions secret
│   └── holdout-ios.md        # hidden iOS XCUITest scenarios on macOS Simulator CI
├── examples/                 # sample HTTP/CLI targets + public demo fixtures
├── scripts/demo.mjs          # one-command cheat-vs-real demo
├── announcements/
│   └── 001-factory-journey-begins.md  # draft X thread (unposted until approved)
├── roles/                    # who does what: Product, QA, Builder, and the flow between them
├── playbooks/
│   ├── spec.md               # first mile: idea -> brief
│   ├── verify.md             # verification gates
│   ├── shift-left.md         # encode corrections
│   └── ship-log.md           # last mile: ship log + X posts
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
| 000 | [factory-v0](ideas/000-factory-v0.md) | In Progress | This repo: the loop, playbooks, and ship log |
| 001 | [holdout-verify-runner](ideas/001-holdout-verify-runner.md) | In Progress | CLI + GitHub Action: hidden black-box acceptance scenarios agents can't read or game. The quality gate for every other project |
| 002 | [holdout-verify-runner-swift](ideas/002-holdout-verify-runner-swift.md) | Shipped (v0.1) | Swift & iOS adaptation: encrypted external XCUITest holdouts running black-box on macOS Simulator CI (`runner-ios/`) |
| 003 | [selective-holdouts-and-sealed-launch](ideas/003-selective-holdouts-and-sealed-launch.md) | Proposed | Faster iOS iteration: `featureMap` runs only the hidden Simulator scenarios a change touches, and DEBUG-only `sealedLaunchStates` jump black-box UI tests straight to states like game-over |
| — | [apple-craft-skills](https://github.com/iamraafay/apple-craft-skills) | Shipped | First public open-source skill pack: 4 Apple-native agent skills. Install: `npx skills add iamraafay/apple-craft-skills` |

**Consumers:** Carry, a puzzle game, is a real-world consumer of the factory. Its code stays in a private repo; its ship log entries and verification results land here.

Have an idea? Open an issue with the **New Idea** form.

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
