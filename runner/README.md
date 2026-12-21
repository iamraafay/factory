# Holdout Verify Runner (v0.1)

Black-box acceptance gate for agent PRs. Hidden scenarios live outside the
coding agent's workspace. The runner boots the real build, executes HTTP and
CLI scenarios, and reports only observable pass/fail results.

## Why

If an agent writes both the code and the tests, CI can go green on a hardcoded
or mocked implementation. Holdout scenarios are the exam the agent cannot read.

## Layout

```
runner/
  src/                 TypeScript CLI and library
  tests/               Unit and integration tests
  action.yml           Reusable GitHub Action
  README.md
examples/
  tasks-api/           Sample HTTP target
  tasks-cli/           Sample CLI target
  holdout-demo-scenarios/   Public demo fixtures only
```

## Local CLI

```bash
npm install --prefix runner
npm run build --prefix runner
node runner/dist/cli.js run --target examples/tasks-api --scenarios examples/holdout-demo-scenarios/http
```

Exit code `0` means every scenario passed. Any failure is non-zero.

The target must contain `holdout.config.yml` with boot settings only:

```yaml
boot:
  cmd: node src/server.js
  timeout: 15
  port: 3847
  healthcheck: http://127.0.0.1:3847/health
```

Optional `boot.docker` runs the boot command in a container when Docker is
available, and falls back to an isolated subprocess otherwise.

## Scenario DSL

One YAML file per scenario:

```yaml
name: created-task-survives-reload
target: http
observable_failure: "created a task, reloaded /tasks, item is missing"
steps:
  - id: create
    http:
      method: POST
      path: /tasks
      json:
        title: "Holdout {{unique}}"
      extract:
        taskId: id
  - id: reload
    http:
      method: GET
      path: /tasks
expect:
  - step: reload
    status: 200
    json_path: "$"
    contains:
      title: "Holdout {{unique}}"
```

Supported executors in v0.1: `http`, `cli`. `browser` is available when
Playwright is already installed. Extra executors can be added with
`registerExecutor()`.

Variables use `{{name}}` and can be extracted from one step for later steps.

## Holdout sources

The runner loads scenarios from either:

- `--scenarios <path>` or `HOLDOUT_SCENARIOS_PATH`
- `--scenarios-repo <git-url>` or `HOLDOUT_REPO`
- `HOLDOUT_SCENARIOS_B64`, a base64 `.tar.gz` bundle stored as a GitHub Actions
  secret, with `--scenarios-subdir <dir>` or `HOLDOUT_SCENARIOS_SUBDIR` to pick
  a folder inside it (see [docs/holdout-secrets.md](../docs/holdout-secrets.md))

Private repo access uses **only** `HOLDOUT_READ_TOKEN` or `HOLDOUT_DEPLOY_KEY`.
It never falls back to `GITHUB_TOKEN`, which coding agents often hold.

Scenarios are copied or cloned into an isolated temp directory outside the
target checkout and deleted when the run ends. They are never written into the
PR workspace.

Give the coding agent a token that cannot read the holdout repo. Keep the
read-only holdout token in CI secrets the agent does not receive.

## Redaction

Reports may include the scenario **name** and `observable_failure` line.
They must not include scenario YAML, raw assertions, holdout file paths, or
secret env values.

## GitHub Action

```yaml
- uses: iamraafay/factory/runner@main
  with:
    target: .
    scenarios-repo: ${{ secrets.HOLDOUT_REPO }}
    token: ${{ secrets.HOLDOUT_READ_TOKEN }}
```

Secret-based setup, with no separate private repo:

```yaml
- uses: iamraafay/factory/runner@main
  with:
    target: examples/tasks-api
    scenarios-b64: ${{ secrets.HOLDOUT_SCENARIOS_B64 }}
    scenarios-subdir: http
```

The workflow in `.github/workflows/holdout-verify.yml` runs on `pull_request`,
`push` to `main`, and `workflow_dispatch`. On pull requests it updates one sticky
comment per target and fails the check when any scenario fails. Without a pull
request (push, manual run) it skips commenting cleanly. Setup steps are in
[docs/holdout-secrets.md](../docs/holdout-secrets.md).

If a PR changes `holdout.config.yml` or workflow files after the gate exists on
the base branch, the check fails unless a maintainer approved the change
(`holdout-config-approved` label, an approving review, or CODEOWNERS).

## Demo

```bash
npm run demo
```

The demo shows a hardcoded sample app passing unit tests and failing holdout
verify, then the real implementation passing holdout verify.
