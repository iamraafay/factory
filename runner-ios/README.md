# Holdout Verify Runner (Swift & iOS)

Black-box holdout verification gate for Swift and iOS pull requests.

## How it works

1. Reads `holdout.config.yml` in the target directory (`scheme`, `project`/`workspace`, `bundleId`, `simulatorDevice`, optional `accessibilityContract`).
2. Decodes `HOLDOUT_IOS_SCENARIOS_B64` (base64 `.tar.gz`) into a private `0700` temp directory **strictly outside `$GITHUB_WORKSPACE`**.
3. Pre-boots a clean iOS Simulator, builds the PR's app unsigned (`CODE_SIGNING_ALLOWED=NO`), and installs the `.app` via `xcrun simctl install`.
4. Runs the standalone external XCUITest bundle against the installed app strictly by `XCUIApplication(bundleIdentifier:)` — no `@testable import`, no shared source files.
5. Parses `.xcresult` output, redacts all Swift test source, assertions, paths, and secrets, and posts a single sticky PR comment with observable pass/fail results only.
6. Shuts down and erases the Simulator and deletes the `0700` temp directory on both pass and fail.

## Tests

```bash
npm test --prefix runner-ios
```

## Local macOS runs

Outside GitHub Actions the runner switches to local mode automatically: `npm run local -- --scenarios-dir <folder>`. See [docs/holdout-ios.md](../docs/holdout-ios.md#running-locally-on-macos).
