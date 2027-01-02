# Hidden iOS Holdout Scenarios (`runner-ios/`)

This guide explains how to author, pack, and run hidden black-box XCUITest holdout scenarios for Swift and iOS apps using `./runner-ios` and the `HOLDOUT_IOS_SCENARIOS_B64` GitHub Actions secret.

## Isolation model

- **Outside the app repo:** Hidden XCUITest files live only on the QA machine, in a private directory (for example `~/holdout-scenarios/ios/`, mode `0700`), never committed to git. Builder, QA and Product each run on their own machine and never share a simulator.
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
git clone --branch v0.7.3 https://github.com/iamraafay/factory.git ~/factory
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
| `--device <name>` / `--os <version>` | from config | Override the Simulator target. `--device` takes a name or an ID. If it doesn't exist, or two have the same name, the run stops. It never uses another one |
| `--keep-simulator` | off | Shut the Simulator down but do not erase it |
| `--report-out <path>` | none | Also write the redacted Markdown report to a file |
| `--no-comment` | n/a | Never post a PR comment; local runs already skip it |

Output is a redacted pass/fail summary on stdout, and the exit code is `0` only if every scenario passed. The default teardown erases the chosen Simulator, so use `--device` to pick a dedicated one or `--keep-simulator` if you care about its state. After `npm run build --prefix ~/factory/runner-ios`, `node ~/factory/runner-ios/dist/cli.js run --local ...` works too.

## Selective holdout runs (`featureMap` + `--changed-only`)

A selective run tests what a pull request could affect. It doesn't replace the full suite, which is part of every [full regression](../skills/factory/flow.md#full-regressions): before a release, and after a merge that touches the core code or whose effect QA couldn't tell.

Add an optional `featureMap` to `holdout.config.yml`. Each feature lists the repo file globs that belong to it and the scenario tags or name prefixes that cover it. The reserved `shared` entry lists files that affect every feature (engine, model, persistence, app entry point). Scenario tags live in the hidden bundle's `manifest.yml`, so the public config only names coarse bucket labels.

```yaml
featureMap:
  shared:
    paths: ["MyApp/MyAppEngine.swift", "MyApp/MyAppModel.swift", "MyApp/MyApp.swift"]
    scenarios: ["core"]            # optional: what --no-full runs when it can't tell what a change affects
  audio-haptics:
    paths: ["MyApp/MyAppSound.swift", "MyApp/MyAppHaptics.swift", "MyApp/Sounds/**"]
    scenarios: ["audio-haptics"]   # "tags" and "prefixes" are accepted as aliases
```

Hidden manifest tags, per scenario (a top-level `tags:` mapping of scenario key to tag list also works):

```yaml
scenarios:
  testSoundToggle:
    name: sound-toggle
    observable_failure: sound did not toggle
    tags: [audio-haptics]
```

A scenario matches a label when one of its tags equals the label, or when its test method name or public name starts with the label (prefix match).

| Flag | Default | Meaning |
| --- | --- | --- |
| `--changed-only` | off | Run only the hidden scenarios for features changed since `--base-ref` |
| `--base-ref <ref>` | `main` | Base ref for `--changed-only`; `origin/<ref>` is tried if `<ref>` does not resolve. Changed files include branch commits since the merge base, staged and unstaged edits, and untracked files |
| `--no-full` | off | With `--changed-only`, never fall back to full. See below |
| `--full` | off | Run every hidden scenario; wins if `--changed-only` is also passed |

With neither flag, the runner behaves exactly as `v0.2.0` and runs the full suite.

**Safety rule: fall back to full.** A `--changed-only` run becomes a full run when a changed file matches no feature glob, matches `shared`, `holdout.config.yml`, project or build config (`*.xcodeproj/**`, `*.xcworkspace/**`, `project.yml`, `Package.swift`, `Package.resolved`, `*.entitlements`, `*.xcconfig`), or `runner-ios/**`; when the repo has no `featureMap`; when the hidden manifest has no tags; when the selected buckets match zero scenarios or the selected tests cannot be targeted; when `--base-ref` cannot be resolved or the diff fails; or when `--full` is passed. The report then shows a short generic line such as `selective run fell back to full: unmapped change`.

**On pull requests: `--changed-only --no-full`.** Where `--changed-only` alone would fall back to full because of a shared, protected or unmapped file, this runs the features it can match plus the core scenarios listed under `shared`. The report then says `Full run needed`, with the reason. If no scenario can be selected at all, the run fails, so it never passes without testing anything.

Selected scenarios are passed to `xcodebuild test` with `-only-testing:<TestTarget>/<TestClass>/<testMethod>`, resolved inside the isolated `0700` temp directory.

**Redaction.** Selective, fallback, and full reports show only the run mode, the public feature buckets that ran, selected/total counts, the generic fallback reason, and pass/fail results. They never print hidden scenario source, hidden file paths, test method identifiers, or the hidden manifest.

## DEBUG-only sealed launch states (`sealedLaunchStates`)

Declare named launch arguments that the app honors only in `#if DEBUG` builds:

```yaml
sealedLaunchStates:
  game-over:
    argument: "--holdout-state=game-over"
    description: Board with no moves left and the game-over report overlay shown
  undo-ready:
    argument: "--holdout-state=undo-ready"
    description: At least one move made so undo is available
```

- **Allow-list (fails closed):** hidden XCUITests launch the app by `XCUIApplication(bundleIdentifier:)` and may pass only declared `launchArguments`. Any `--holdout-state...` argument that is not declared fails the run, and when states are declared every other argument passed through `launchArguments` must be declared too.
- **Static release-safety check (required when states are declared):** the runner scans the app's Swift sources for every read of a declared argument and requires each one to sit inside a `#if DEBUG` block, tracking nested conditionals, `#else`, and `#elseif`. The run fails if a read is outside the guard or if no handler reads the declared states.
- **Release build check (optional):** pass `--release-check` or set `releaseSafety: { releaseBuildCheck: true }` to build the `Release` configuration and confirm the binary does not contain the sealed-state argument strings.

```yaml
releaseSafety:
  releaseBuildCheck: true
```

A failing sealed-launch or release-safety check fails the holdout run. The argument allow-list and static guard check run before the Simulator tests start; the Release build check runs after them.

The GitHub Action accepts optional `changed-only`, `no-full`, `full`, and `release-check` inputs; `changed-only` uses the action's `base` input (or the pull request base branch) as `--base-ref`.
