# 000 — factory v0

- **Status:** building
- **Platform / Stack:** Markdown + GitHub (Issues, Projects, Actions); coordinator agent; cloud worker agents
- **Owner:** @iamraafay
- **Created:** 2026-12-21

## Problem

Agents can write code fast, but without a repeatable loop around them the output is half-finished repos and unverified slop. Shipping every day needs a pipeline: clear specs in, verified work out, and a public record of both.

## Target User

Solo builders and small teams who want to ship software daily with agents and show the work. First user: the author.

## Non-goals

- No custom orchestrator or agent framework. Use existing coordinator and cloud-worker tools.
- No autonomous triggers (cron, auto-pickup of issues) until the loop is proven on 1–2 real projects.
- No private product code or credentials in this repo.
- No platform lock-in. The loop applies to web, backend, mobile, CLI, and AI-native projects.

## Demoable Output

A 20–30s clip: open an idea issue on a phone, watch the coordinator turn it into a spec, a cloud worker open a PR, the verification gate fail once and then pass, and the ship log entry appear.

## Verification Gate / Holdout Scenarios

v0.1 is verified when all of these hold:

- [ ] **S1 — Intake:** a new issue from the `idea.yml` form can be turned into `ideas/NNN-*.md` that follows the [idea template](../skills/factory/templates/story.md) with every section filled.
- [ ] **S2 — Isolation:** two workers run on two specs at the same time without touching each other's branches or files.
- [ ] **S3 — Gate blocks bad work:** a worker PR with a failing holdout scenario is not merged, and the failure is reported back to the worker.
- [ ] **S4 — Gate passes good work:** a PR with passing tests and scenarios is ready for human review with proof attached.
- [ ] **S5 — Shift-left:** one real agent mistake is turned into a lint, test, type, or skill, and the same mistake fails CI afterwards.
- [ ] **S6 — Ship log:** a merged PR produces a dated `shiplog/YYYY-MM-DD.md` entry and an X-ready post draft.
- [ ] **S7 — Two real projects:** Idea #001 and one more run end-to-end through the loop before any autonomous trigger is added.

## Ship Log Links

- [2026-12-21 — Day 0](../shiplog/2026-12-21.md)
