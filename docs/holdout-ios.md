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
