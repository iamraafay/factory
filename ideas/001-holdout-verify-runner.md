# 001 — Holdout Verify Runner

- **Status:** building
- **Platform / Stack:** Stack-agnostic CLI + GitHub Action. TypeScript/Node for v0.1 (single bundled binary later). Targets any web app, REST/GraphQL API, or CLI in any language.
- **Owner:** @iamraafay
- **Created:** 2026-12-21

## Problem

When a coding agent writes both the implementation and the tests in the same repo, it can reward-hack: weaken assertions, mock out the behavior under test, or hardcode outputs so CI goes green. The tests prove the agent agrees with itself, not that the software works. Today the usual fix is a human re-reading every diff, which does not scale with daily agent output.

## Target User

Builders running coding agents against their own repos who want a merge gate the agent cannot read or edit. First user: the author, gating the factory's own projects (including Carry).

## Solution

Move acceptance scenarios out of the agent's reach, like a holdout set in ML.

1. Scenarios live in a private holdout location: a separate private repo or a CI secret path. The coding agent's workspace and token never include it.
2. On every PR (or locally via CLI for maintainers), the runner boots the PR's real build and runs the scenarios black-box: HTTP calls, CLI invocations, or headless browser flows.
3. It reports only observable results: pass/fail per scenario, redacted logs, and screenshots. The scenario source is never printed.
4. The agent reads the observable failure ("create task, reload /tasks, item is missing"), fixes the real behavior, and pushes again.

## Architecture

```mermaid
flowchart LR
    PR["PR opened / updated"] --> GH["GitHub Action or local CLI"]
    GH --> F["Holdout Fetcher"]
    F -->|"private repo / secret path"| S[("Holdout scenarios")]
    GH --> B["Target Boot + Healthcheck"]
    B --> X["Black-box Executors<br/>HTTP | CLI | Playwright"]
    S --> X
    X --> R["Redactor"]
    R --> C["PR Commenter + check status"]
    R --> E["Exit code (CLI)"]
```

Components:

- **Scenario DSL (YAML).** One file per scenario: `name`, `target`, `steps[]`, `expect[]`. Step types: `http`, `cli`, `browser`. Assertions on status, body JSON path, stdout/exit code, DOM text, or screenshot presence. Variables carry state across steps (e.g. created ID).
- **Holdout Fetcher.** Pulls scenarios at run time from a private repo (read-only deploy key) or a mounted secret path. Never writes them into the workspace the PR code can read; fetched to a temp dir outside the checkout and deleted after the run.
- **Target Boot + Healthcheck Harness.** Runs a configured boot command from the PR checkout (`boot.cmd`, `boot.healthcheck`, `boot.timeout`), waits for health, tears down on exit. Config lives in the public repo as `holdout.config.yml` (boot only, no scenarios).
- **Black-box Executors.** HTTP (fetch), CLI (spawn with timeout), Playwright (headless Chromium). Executors only see the running target, never its source.
- **Redacted Reporter / PR Commenter.** Emits per-scenario status, a one-line observable failure message, redacted logs (scenario source, secrets, and holdout file paths stripped), and screenshots. Posts one updating PR comment and sets a required check status.

## Non-goals

- Not a replacement for unit or integration tests; those still run and still must pass.
- Not a hosted cloud test farm in v0.1. Runs on the GitHub Actions runner or the maintainer's machine.
- Not tied to any app framework, language, or deploy platform.
- Not a way to generate scenarios automatically in v0.1; humans (or a separate trusted agent) author them.

## Demoable Output

See the demo script below. Start state: an agent PR with green unit tests. One action: push. Visible result: the holdout check goes red with an observable failure, then green after the real fix.

## Verification Gate / Holdout Scenarios

v0.1 is verified when all of these hold:

- [ ] Unit/integration tests for the runner pass in CI
- [ ] Scenario 1: given a sample app and a PR that hardcodes the response for the visible test input, when the PR's unit tests run, then they pass, and when the holdout check runs, then it FAILS.
- [ ] Scenario 2: given the failing PR, when the PR comment is posted, then it names the scenario and the observable failure (e.g. "item missing after reload") and contains no substring of the scenario file contents or its path.
- [ ] Scenario 3: given the agent pushes a real fix, when the check re-runs, then the holdout check is GREEN and the same PR comment updates in place.
- [ ] Scenario 4: given the local CLI (`holdout run --target . --scenarios <path>`), when any scenario fails, then exit code is non-zero; when all pass, exit code is 0.
- [ ] Scenario 5: given a PR that modifies `holdout.config.yml` to skip scenarios or point boot at a stub, then the check fails (config changes require maintainer approval via CODEOWNERS).
- [ ] Scenario 6: given the scenarios are stored in a private repo, when the agent's token is used, then it cannot read that repo (checked in the runner's setup docs/test).
- [ ] Live check: run against a real sample app (HTTP) and a sample CLI, capture the red and green PR checks as proof.

## Demo Script Outline (X post, 20–30s)

1. **0–6s — The cheat.** Screen: agent PR diff where the handler hardcodes the expected value. CI: unit tests green.
2. **6–13s — The catch.** Same PR: the Holdout Verify check goes red. Comment shows only the observable failure, no scenario source.
3. **13–22s — The fix.** Agent reads the comment, replaces the hardcode with real logic, pushes.
4. **22–30s — Green.** Holdout check turns green, comment updates. Caption: "the agent can't read the exam."

## Ship Log Links

- 2026-12-21: speced as Idea #001 (see [announcement draft](../announcements/001-factory-journey-begins.md)).
