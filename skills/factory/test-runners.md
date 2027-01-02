# Test runners

Optional. A runner runs QA's hidden tests against a build, for example on every pull request, and reports only what passed or failed. The rest of the factory works without one.

| The project is | Runner | Needs |
|---|---|---|
| A website, web API or command-line tool, in any language | `runner` | Node 20 or later |
| An iPhone or iPad app | `runner-ios` | A Mac with Xcode, and Node 20 or later |
| Anything else, such as an Android, Windows or Mac app | None yet | QA runs its own hidden tests and reports by criterion |

The runners are in the [factory repository](https://github.com/iamraafay/factory), not in this skill. Use the same version for both.

## With GitHub Actions

1. Add `holdout.config.yml` to the project. It says how to start the product, and contains no tests.
2. QA stores the hidden tests as an encrypted Actions secret. Outside that secret, they stay on the QA machine until the story passes. The Builder doesn't see them while its build is being checked.
3. Add a workflow that checks out the project with `fetch-depth: 0`, installs Node and the project's own dependencies, then runs:

```yaml
- uses: iamraafay/factory/runner@v0.7.3
  with:
    target: .
    scenarios-b64: ${{ secrets.HOLDOUT_SCENARIOS_B64 }}
```

Browser tests also need this step before it:

```yaml
- run: npx --yes playwright@1.66.1 install --with-deps chromium
```

For an iPhone or iPad app, use `iamraafay/factory/runner-ios@v0.7.3` on QA's own Mac, with the secret `HOLDOUT_IOS_SCENARIOS_B64`. Roles never share that machine or a simulator. The runner erases the simulator it used, and doesn't delete it. Set `simulatorDevice` to one you were [given](flow.md#simulators), by name or ID. If it doesn't exist, the runner stops and never takes another one. With Hallkeeper, run it during your turn with `--keep-simulator`, and erase with Hallkeeper's `reset` instead. Never point it at [the one kept for CI](flow.md#simulators).

Always name a version, never `main`, so the checks change only when the project chooses to update.

## Without GitHub Actions

Check out the factory at the same version, outside the project, and run the command:

```bash
git clone --depth 1 --branch v0.7.3 https://github.com/iamraafay/factory.git ~/factory
npm ci --prefix ~/factory/runner
npm run build --prefix ~/factory/runner
node ~/factory/runner/dist/cli.js run --target . --scenarios ~/holdout-scenarios
```

It exits with `0` only if every scenario passed. Pull request comments work only on GitHub.

## On a pull request

[CI](flow.md#third-trial-ci-before-qa) runs the project's own tests first. Make the runner's job wait for them, such as with `needs` in GitHub Actions, so no hidden tests run on a build that is going back to the Builder anyway.

QA picks [the cases the change could affect](roles/qa.md#the-run-plan).

- **`runner-ios`** picks them itself with `--changed-only --no-full`, or `changed-only: "true"` and `no-full: "true"` in GitHub Actions. It needs a `featureMap` that says which files belong to which feature. If it can't place a change, it runs the core tests and reports "Full run needed". That means a [full regression](flow.md#full-regressions) after the merge. If it can't pick any test, it fails.
- **`runner`** has no such option. It runs every scenario in the folder it's given, so give it a folder with only the ones you need.

## Every night

Optional, and off by default. It doesn't replace a [full regression](flow.md#full-regressions). A scheduled job runs the full suite once enough has changed. It needs only git and the project's tests, and starts no agent. Save this as a script in the project, with the project's own test command, and its [core code](SKILL.md#project-settings) as the shared paths:

```sh
#!/bin/sh
# Exit code 0: nothing to do, or everything passed.
sh <skill folder>/scripts/full-run-due.sh --lines 300 --shared src/core --shared package-lock.json
case $? in
  0) ;;
  1) exit 0 ;;
  *) exit 1 ;;
esac

set -e
commit=$(git rev-parse origin/main)
git checkout --quiet --detach "$commit"
npm ci
npm test
git push --quiet --force origin "$commit:refs/tags/last-full-run"
```

- **Run it in its own clone,** not in a folder someone is working in, because it checks out the main branch.
- **Schedule it** with cron, launchd or a GitHub Actions `schedule`. In Actions, give the job `contents: write` so it can move the tag.
- **The tag `last-full-run`** marks the last commit that passed. It moves only after a pass, so after a failed run the same changes still count the next night. The first night always runs, because there is no tag yet. The tag is authored as the project owner. See [commit attribution](flow.md#commit-attribution).
- **Make sure a failure reaches someone.** The job exits with an error if a test fails or the check itself breaks.

`full-run-due.sh --help` lists every option.

## Full guides

- [Settings, scenario format and commands](https://github.com/iamraafay/factory/blob/v0.7.3/runner/README.md)
- [Hidden tests as a secret](https://github.com/iamraafay/factory/blob/v0.7.3/docs/holdout-secrets.md)
- [iPhone and iPad apps](https://github.com/iamraafay/factory/blob/v0.7.3/docs/holdout-ios.md)
