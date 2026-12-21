# 002 — Holdout Verify Runner (Swift & iOS)

- **Status:** shipped (v0.1)
- **Platform / Stack:** Swift / Xcode / iOS Simulator + GitHub Actions (`macos-latest`). Adapts [Idea #001](001-holdout-verify-runner.md) to native Apple-platform apps and Swift CLIs.
- **Owner:** @iamraafay
- **Created:** 2026-12-21

## Problem

When a coding agent works on a Swift or iOS repo, it writes both the app code and the `XCTest` / `XCUITest` targets in the same Xcode project. Just like in web and backend repos, an agent can reward-hack to get a green build: weaken assertions, bypass state persistence, hardcode outputs for visible test inputs, or add test-only shortcuts behind launch arguments. Green unit tests in the PR prove the agent agrees with itself, not that the built `.app` actually works for a user.

## Target User

iOS, macOS, and Swift builders using coding agents on native repos who want a black-box merge gate the agent cannot inspect or modify. First consumer: Carry's native iOS app.

## Solution

Apply the same ML-style holdout split from Idea #001 to compiled Apple builds:

1. **Encrypted hidden scenarios.** Holdout scenarios live in an encrypted GitHub Actions secret (`HOLDOUT_SCENARIOS_B64` — a base64 `.tar.gz` bundle, never committed to the app repo and unreadable by the coding agent). A bundle can hold:
   - **External XCUITest flows** (a standalone hidden UI test target that launches the built app strictly by `bundleIdentifier` — no `@testable import`, no shared source).
   - **CLI checks** against a built SwiftPM / macOS binary.
   - **HTTP checks** if the app, widget server, or companion service exposes a local endpoint.
2. **Black-box execution against the PR build.** On every PR, CI compiles the PR branch into a real `.app` bundle (or Swift binary), installs it into a fresh iOS Simulator, decrypts the holdout bundle into an isolated `0700` temp directory outside the checkout, and runs the hidden scenarios against the installed build.
3. **Observable failures only.** The runner redacts `.xcresult` output, logs, and temp paths, then posts or updates one sticky PR comment listing only the observable failure (for example, *"paired unlike tiles instead of blocking after swipe"*) plus optional redacted failure screenshots. No hidden test code, assertions, or bundle paths ever appear in CI logs or PR comments.
4. **Fix loop.** The agent reads the observable failure, fixes the real app behavior, and pushes again until the holdout check turns green.

## Architecture

```mermaid
flowchart LR
    PR["PR opened / updated"] --> MAC["GitHub Actions (macos-latest)"]
    MAC --> BUILD["xcodebuild / swift build<br/>Produces .app or CLI binary"]
    MAC --> SIM["Boot fresh iOS Simulator<br/>xcrun simctl boot + install"]
    MAC --> DEC["Decrypt HOLDOUT_SCENARIOS_B64<br/>into isolated 0700 temp dir"]
    BUILD --> SIM
    SIM --> RUN["Black-box Runner<br/>External XCUITest | CLI | HTTP"]
    DEC --> RUN
    RUN --> RED["Redactor + xcresult parser<br/>Strip paths, secrets, test source"]
    RED --> CMT["Sticky PR Comment + Check Status"]
```

Components:

- **`holdout.config.yml` (public repo, CODEOWNERS-protected).** Declares only how to build and identify the target (`scheme`, `project`/`workspace`, `bundleId`, `simulatorDevice`, `iosVersion`, optional `cliBinary`), plus the public accessibility-identifier contract if UI flows rely on IDs. Contains zero scenario definitions.
- **Build & Simulator Harness.** Runs `xcodebuild build` for the iOS Simulator destination while pre-booting a clean Simulator (`xcrun simctl boot`), installs the built `.app` (`xcrun simctl install`), and erases/shuts down the Simulator on exit so no state leaks across runs.
- **Isolated Holdout Unpacker.** Reuses the Idea #001 bundle decoder (`HOLDOUT_SCENARIOS_B64`, path-traversal checks, size cap, `0700` temp directory outside `$GITHUB_WORKSPACE`, guaranteed cleanup).
- **External XCUITest Executor.** Compiles or runs a standalone holdout UI test bundle targeting `XCUIApplication(bundleIdentifier: config.bundleId)` via `xcodebuild test-without-building` / `xcodebuild test` against the already-installed `.app`. Never links against app source or uses `@testable import`.
- **CLI & HTTP Executors.** Reuses Idea #001's CLI and HTTP executors directly for SwiftPM CLIs or apps exposing a local HTTP interface.
- **Redacted Reporter & Tamper Check.** Parses `.xcresult` summaries (`xcrun xcresulttool`), strips all holdout filenames, line numbers, Swift assertion expressions, and temp paths, flags unapproved edits to `holdout.config.yml` or `.github/workflows/`, and updates one sticky PR comment.

## Key Differences from the Web/CLI Version (Idea #001)

| Dimension | Web / CLI (Idea #001) | Swift / iOS (Idea #002) |
|---|---|---|
| **Boot & startup time** | Sub-second subprocess or container boot on Ubuntu Linux | 1–4 min cold `xcodebuild` + Simulator boot; needs SPM/DerivedData caching and parallel Simulator pre-boot |
| **Headless execution** | Fully headless (HTTP, CLI, headless Chromium) on cheap Linux runners | No true headless mode for XCUITest — requires a macOS windowserver + Simulator (~10x CI runner minute cost) |
| **Test target isolation** | External process talks over localhost or stdin/stdout | Xcode's own `*UITests` target lives inside the repo where agents can read/edit it; holdout UI tests must live in a **separate** external project/package targeting the app strictly by `bundleIdentifier` |
| **UI stability contract** | DOM selectors / JSON paths | Relies on a public `accessibilityIdentifier` / visible-label contract documented in the repo without revealing the test flows |
| **Hardware & device coverage** | Single Linux container covers almost all behavior | Simulator covers core logic and UI, but haptics, Metal rendering, widgets, and hardware states (e.g. foldable hinge layouts) require an optional physical device farm or self-hosted Mac + attached iPhone in v0.2 |

## Non-goals

- Not a replacement for the repo's own `XCTest` / Swift Testing unit suites; those still run and must pass.
- Not a full cloud device farm in v0.1 — starts on GitHub-hosted `macos-latest` Simulator runners, with self-hosted Mac / physical device farm as a v0.2 backend.
- Not an automatic test generator; humans (or a separate trusted maintainer session) author the hidden scenarios.

## Acceptance Criteria

v0.1 is verified when all of these hold:

- [ ] **Cheat detection (iOS):** Given a sample SwiftUI iOS app PR where an agent takes a shortcut (e.g., hardcoding a screen state or skipping a game rule) that passes the repo's own `XCTest` suite, the Holdout Verify check FAILS on the macOS Simulator runner.
- [ ] **Zero leakage:** The PR comment and CI logs report only the scenario name and observable failure (plus optional redacted screenshot) and contain zero substrings of the hidden Swift test code, assertions, base64 secret, or temp directory paths.
- [ ] **Real fix turns green:** When the agent pushes the real fix, the holdout check passes and updates the same sticky PR comment in place.
- [ ] **Target isolation:** The hidden XCUITest bundle compiles and executes outside `$GITHUB_WORKSPACE` with no `@testable import` and no access to app source files, targeting only the installed `.app` via `bundleIdentifier`.
- [ ] **Tamper protection:** A PR modifying `holdout.config.yml`, the Xcode build scheme to inject a stub, or `.github/workflows/holdout-verify-ios.yml` is flagged and requires `@iamraafay` approval via `CODEOWNERS`.
- [ ] **Clean teardown:** Simulator state is erased and the `0700` holdout temp directory is deleted on both pass and fail.
- [ ] **Live consumer proof:** Runs green on a real PR in the native Carry iOS repo (catching a seeded shortcut first, then passing on the real fix).

## Demo Script Outline (X post, 25–30s)

1. **0:00–0:06 — The Swift Shortcut:** PR diff on a SwiftUI app where an agent weakens a rule or hardcodes a score to satisfy its own `XCTest`. Caption: *"Agent opens an iOS PR. Its own XCTests pass."*
2. **0:06–0:14 — Simulator Holdout Catches It:** Cut to GitHub Actions on macOS booting the iOS Simulator, running an encrypted external XCUITest bundle, and failing red. Zoom into the sticky PR comment showing only the observable UI failure. Caption: *"Hidden XCUITest holdout catches it on a real Simulator — zero test code leaked."*
3. **0:14–0:22 — Real Fix Pushed:** Agent reads the observable failure, fixes the real Swift logic, and pushes a second commit.
4. **0:22–0:28 — All Green:** Both unit tests and the iOS holdout gate flip green on the PR. Caption: *"Same rule for native apps: the agent can't read the exam."*

## Ship Log Links

- (To be added as implementation starts.)
