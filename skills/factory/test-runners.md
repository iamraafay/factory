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
2. QA stores the hidden tests as an encrypted Actions secret. The Builder never sees it.
3. Add a workflow that checks out the project with `fetch-depth: 0`, installs Node and the project's own dependencies, then runs:

```yaml
- uses: iamraafay/factory/runner@v0.3.1
  with:
    target: .
    scenarios-b64: ${{ secrets.HOLDOUT_SCENARIOS_B64 }}
```

Browser tests also need this step before it:

```yaml
- run: npx --yes playwright@1.66.1 install --with-deps chromium
```

For an iPhone or iPad app, use `iamraafay/factory/runner-ios@v0.3.1` on a macOS machine, with the secret `HOLDOUT_IOS_SCENARIOS_B64`.

Always name a version, never `main`, so the checks change only when the project chooses to update.

## Without GitHub Actions

Check out the factory at the same version, outside the project, and run the command:

```bash
git clone --depth 1 --branch v0.3.1 https://github.com/iamraafay/factory.git ~/factory
npm ci --prefix ~/factory/runner
npm run build --prefix ~/factory/runner
node ~/factory/runner/dist/cli.js run --target . --scenarios ~/holdout-scenarios
```

It exits with `0` only if every scenario passed. Pull request comments work only on GitHub.

## Full guides

- [Settings, scenario format and commands](https://github.com/iamraafay/factory/blob/v0.3.1/runner/README.md)
- [Hidden tests as a secret](https://github.com/iamraafay/factory/blob/v0.3.1/docs/holdout-secrets.md)
- [iPhone and iPad apps](https://github.com/iamraafay/factory/blob/v0.3.1/docs/holdout-ios.md)
