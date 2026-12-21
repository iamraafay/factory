# Hidden holdout scenarios as an Actions secret

Holdout scenarios are the exam a coding agent cannot read. This setup stores
them as one encrypted GitHub Actions secret, so no separate private repository is
needed. The secret is never committed, and the repo only contains the public demo
fixtures in `examples/holdout-demo-scenarios/`.

## How it works

1. You write scenario YAML in a folder **outside** the repo checkout.
2. You pack the folder into a `.tar.gz`, base64-encode it, and store it with
   `gh secret set HOLDOUT_SCENARIOS_B64`.
3. In CI, `.github/workflows/holdout-verify.yml` passes the secret to the
   `./runner` action as `scenarios-b64`. The runner:
   - decodes it in memory and unpacks it into a fresh `0700` temp directory
     outside the target checkout,
   - rejects bundles with absolute paths, `..` segments, links, or devices, and
     caps the decoded size at 5 MB,
   - runs the scenarios against the booted target,
   - deletes the temp directory when the run ends, even on failure.
4. Reports show only the scenario name and its `observable_failure` line. The
   scenario YAML, assertions, temp paths, and the secret value are redacted from
   logs and the sticky PR comment. The secret is also never forwarded to the
   booted target or its CLI commands.
5. On `pull_request` the runner updates one sticky comment per target (`http`,
   `cli`). On `push` to `main` and `workflow_dispatch` there is no PR, so
   commenting is skipped and the job result is the signal.

## Bundle layout

```
holdout-scenarios/
  http/    # scenarios for examples/tasks-api (target: http)
  cli/     # scenarios for examples/tasks-cli (target: cli)
```

The workflow runs `http/` against `examples/tasks-api` and `cli/` against
`examples/tasks-cli` using the `scenarios-subdir` input. Scenario syntax is
documented in [runner/README.md](../runner/README.md).

## Set up or update the secret

Keep the plaintext folder outside the repo (for example `~/holdout-scenarios`).

```bash
# 1. Pack and encode
tar -czf /tmp/holdout-bundle.tgz -C ~/holdout-scenarios http cli
base64 -w0 /tmp/holdout-bundle.tgz > /tmp/holdout-bundle.b64   # macOS: base64 -i FILE | tr -d '\n'

# 2. Check it locally before uploading
npm run build --prefix runner
HOLDOUT_SCENARIOS_B64="$(cat /tmp/holdout-bundle.b64)" HOLDOUT_SCENARIOS_SUBDIR=http \
  node runner/dist/cli.js run --target examples/tasks-api

# 3. Store it as an encrypted repository secret (read from stdin, never in shell history)
gh secret set HOLDOUT_SCENARIOS_B64 -R iamraafay/factory < /tmp/holdout-bundle.b64
gh secret list -R iamraafay/factory

# 4. Clean up
rm -f /tmp/holdout-bundle.tgz /tmp/holdout-bundle.b64
```

Re-running `gh secret set` replaces the value. GitHub Actions secrets are
limited to 48 KB, so keep the bundle small.

## Verify in CI

Push to `main` or run the workflow by hand:

```bash
gh workflow run "Holdout Verify" -R iamraafay/factory
gh run list -R iamraafay/factory --workflow "Holdout Verify" --limit 3
```

## Precedence and fallbacks

The runner picks one scenario source: `--scenarios` / `HOLDOUT_SCENARIOS_PATH`,
then `HOLDOUT_SCENARIOS_B64`, then `--scenarios-repo` / `HOLDOUT_REPO`. The
private-repo and local-path options still work.

When neither `HOLDOUT_SCENARIOS_B64` nor `HOLDOUT_REPO` is available to a run
(for example a pull request from a fork, where GitHub withholds secrets), the
workflow falls back to the public demo fixtures. Treat that run as a smoke test,
not as the real gate.

## Limits to know

- Anyone who can edit the workflow on a branch can try to print the secret.
  Workflow and `holdout.config.yml` changes are flagged by tamper detection and
  covered by CODEOWNERS; keep branch protection on so they need maintainer review.
- Do not give coding agents permission to read repository secrets or to approve
  their own workflow changes.
