# Hidden iOS Holdout Scenarios (`runner-ios/`)

This guide explains how to author, pack, and run hidden black-box XCUITest holdout scenarios for Swift and iOS apps using `./runner-ios` and the `HOLDOUT_IOS_SCENARIOS_B64` GitHub Actions secret.

## Isolation model

- **Outside the app repo:** Hidden XCUITest files live in a private directory on your machine (for example `~/holdout-scenarios/ios/`, mode `0700`), never committed to git.
- **Outside `$GITHUB_WORKSPACE` in CI:** At runtime on `macos-latest`, `runner-ios` decodes `HOLDOUT_IOS_SCENARIOS_B64` into a private `0700` temp directory strictly outside the repository checkout.
- **No `@testable import`:** The standalone XCUITest project builds without linking the app target and launches the PR's built `.app` strictly via `XCUIApplication(bundleIdentifier:)`.
- **Public accessibility-ID contract:** The app repo declares stable `accessibilityIdentifier` keys in `holdout.config.yml`. Agents see the contract, never the hidden test flows.
- **Redacted output & clean teardown:** `.xcresult` results are mapped to manifest `observable_failure` strings and scrubbed of Swift source, assertions, file paths, temp directories, and secret values. Simulator state is shut down and erased and the temp directory is deleted on both pass and fail.

## Authoring a hidden XCUITest bundle

Create a directory outside git (`chmod 700 ~/holdout-scenarios/ios`) containing:

- `manifest.yml` — maps XCUITest method names to public scenario names and observable failure messages.
- `project.yml` — standalone XcodeGen spec for a `bundle.ui-testing` target with `USES_XCTRUNNER: YES` and no host app dependency.
- `Sources/HoldoutUITests.swift` — black-box UI tests launching `XCUIApplication(bundleIdentifier: ProcessInfo.processInfo.environment["HOLDOUT_TARGET_BUNDLE_ID"] ?? "com.example.App")`.

## Packing and uploading the secret

```bash
tar -czf /tmp/holdout-ios-bundle.tgz -C ~/holdout-scenarios/ios manifest.yml project.yml Sources
base64 -w0 /tmp/holdout-ios-bundle.tgz | gh secret set HOLDOUT_IOS_SCENARIOS_B64 -R <owner>/<repo>
rm -f /tmp/holdout-ios-bundle.tgz
```

On macOS, use `base64 -i /tmp/holdout-ios-bundle.tgz | tr -d '\n'`.

## Target configuration (`holdout.config.yml`)

```yaml
platform: ios
scheme: TasksApp
project: TasksApp.xcodeproj
bundleId: com.factory.TasksApp
simulatorDevice: iPhone 16
iosVersion: latest
accessibilityContract:
  task-title-input: Text field for entering a new task title
  add-task-button: Button that submits the new task
  task-list: List container showing persisted tasks
  task-error-banner: Error banner displayed when submitting a blank title
```

## Wiring the GitHub Actions workflow

See [`.github/workflows/holdout-verify-ios.yml`](../.github/workflows/holdout-verify-ios.yml) for the complete `macos-latest` workflow that runs unit tests and invokes `./runner-ios` with `secrets.HOLDOUT_IOS_SCENARIOS_B64`.

## Running locally on macOS

The same runner works on your Mac with no GitHub environment variables. Local mode turns on automatically whenever `GITHUB_ACTIONS` is not `true` (or pass `--local`). It needs macOS, Xcode with `xcodebuild` and `xcrun simctl`, Node 20+, and `brew install xcodegen` for projects defined by `project.yml`. A preflight check fails fast with a fix-it message on Linux or without Xcode tools.

One-time setup:

```bash
git clone https://github.com/iamraafay/factory.git ~/factory
git -C ~/factory checkout ios-runner-local-macos
npm ci --prefix ~/factory/runner-ios
```

Run against the bundled example app with the public demo scenarios:

```bash
cd ~/factory/examples/ios-tasks-app
npm --prefix ~/factory/runner-ios run local -- \
  --scenarios-dir ~/factory/examples/holdout-demo-scenarios/ios \
  --report-out /tmp/holdout-report.md
```

Run against another local iOS repo, such as a private app, using your hidden scenarios:

```bash
cd ~/code/MyPrivateApp        # contains holdout.config.yml
npm --prefix ~/factory/runner-ios run local -- \
  --scenarios-dir ~/holdout-scenarios/ios \
  --device "iPhone 16" --os 18.2
```

Scenario sources, in precedence order:

| Flag / env | Meaning |
| --- | --- |
| `--scenarios-dir <path>` | Folder with `manifest.yml`, `project.yml`, `Sources/`; copied into an isolated `0700` temp dir outside the repo |
| `--bundle-file <path>` | File containing the base64 bundle (a raw `.tgz` also works) |
| `--bundle-b64 <string>` or `HOLDOUT_IOS_SCENARIOS_B64` | Inline base64 bundle; prefer the env var, since flags show up in `ps` |
| `--scenarios <path>` | Public demo fallback when none of the above is set |

Use only one of the three explicit flags at a time. Hidden scenarios are never written inside your repo; the temp directory is deleted when the run ends.

Other local options:

| Flag | Default | Meaning |
| --- | --- | --- |
| `--config <path>` | `./holdout.config.yml` | Config file; project paths resolve next to it unless you pass `--target <dir>` |
| `--workspace <path>` | current directory | Repo under test (used for temp-dir isolation and tamper checks) |
| `--device <name>` / `--os <version>` | from config | Override the Simulator target |
| `--keep-simulator` | off | Shut the Simulator down but do not erase it |
| `--report-out <path>` | none | Also write the redacted Markdown report to a file |
| `--no-comment` | n/a | Never post a PR comment; local runs already skip it |

Output is a redacted pass/fail summary on stdout, and the exit code is `0` only if every scenario passed. The default teardown erases the chosen Simulator, so use `--device` to pick a dedicated one or `--keep-simulator` if you care about its state. After `npm run build --prefix ~/factory/runner-ios`, `node ~/factory/runner-ios/dist/cli.js run --local ...` works too.
