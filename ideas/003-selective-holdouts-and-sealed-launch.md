# 003 — Selective Holdouts & Sealed Launch States

- **Status:** released (v0.3.0)
- **Platform / Stack:** Swift / Xcode / iOS Simulator on a cloud macOS VM (local macOS mode of `runner-ios`, [`v0.2.0`](https://github.com/iamraafay/factory/tree/v0.2.0)). Extends [Idea #002](002-holdout-verify-runner-swift.md).
- **Owner:** @iamraafay
- **Created:** 2026-12-22

## Problem

The iOS holdout gate from Idea #002 runs every hidden Simulator XCUITest scenario on every run. That is the right default for a merge or release gate, but during tight agent iteration it wastes time and Simulator slots: a one-line change to the sound toggle still boots the Simulator and replays every onboarding, undo, scoring, and game-over flow.

Black-box UI tests also start from a cold, empty app. To check a late-game state, a hidden scenario has to walk through slow multi-step setup first: dismiss the first-launch intro, then play dozens of moves to reach game-over, a near-best score, or an undo-ready board. That setup is slow, flaky, and makes each scenario longer than the behavior it actually checks.

## Target User

iOS and Swift builders running coding agents against native repos who already use `runner-ios` as a black-box gate and want faster iteration without weakening the gate. First consumer: a real native iOS app, where the full holdout run currently takes about 1m 46s on a cloud Mac.

## Solution

Add two optional, maintainer-owned features to `holdout.config.yml` and `runner-ios`, and place them inside a three-step verification ladder.

### Part 1 — Feature Map (`featureMap`) & Selective Holdout Runs

1. **Optional `featureMap` in `holdout.config.yml`.** Maps feature names to the repo file globs that belong to that feature and to the scenario tags or name prefixes that cover it:
   - Scenario tags live in the hidden bundle's `manifest.yml` (outside the app repo), so the public config can name tag buckets without listing hidden scenario files. Tags or prefixes are coarse bucket labels, not scenario source.
   - A reserved `shared` entry lists globs that affect every feature (engine, model, persistence, app entry point). A change there always means a full run.
2. **CLI flags.**
   - `--changed-only` selects scenarios by diff. It takes `--base-ref <ref>` (default `main`) and compares the working tree and commits against that ref, reusing the same git diff the tamper check already resolves.
   - `--full` runs every hidden scenario. It is the default for merge and release gates, and it wins if both flags are passed.
   - With neither flag, behavior is unchanged from `v0.2.0`: the full suite runs.
3. **Safety rule: fall back to full.** A selective run automatically becomes a full run when any of these hold:
   - A changed file matches no `featureMap` glob (including `shared`).
   - A changed file matches `shared`, `holdout.config.yml`, project or build config (`*.xcodeproj/**`, `*.xcworkspace/**`, `project.yml`, `Package.swift`, `Package.resolved`, `*.entitlements`, `*.xcconfig`), or `runner-ios` itself.
   - The target repo has no `featureMap`, the hidden manifest has no tags, a selected tag matches zero scenarios, `--base-ref` cannot be resolved, or the diff cannot be computed.
   - `--full` is passed.
   The fallback reason is reported as a short, generic line (for example, *"selective run fell back to full: unmapped change"*) without listing hidden scenario names.
4. **Redaction rule.** Stdout, the Markdown report, and any PR comment show only which feature buckets ran (and whether the run fell back to full) plus observable pass/fail counts. They never print hidden scenario source, hidden scenario file paths, or the hidden manifest. Existing per-scenario output rules from Idea #002 still apply.

Selective runs are an iteration aid only. A `--changed-only` pass never replaces the full suite before merge or release.

> **Changed in v0.5.0:** a merge no longer needs the full suite. It runs [overnight once enough has changed](../skills/factory/flow.md#the-nightly-full-run), and before a release. `--no-full` keeps a pull request from falling back to it.

### Part 2 — DEBUG-only Sealed Launch States (`sealedLaunchStates`)

1. **Optional `sealedLaunchStates` map in `holdout.config.yml`.** Declares named launch arguments that the app honors only in `#if DEBUG` builds, each with a plain description of the state it seeds. For example:
   - `--holdout-state=skip-intro` — first-launch intro already dismissed.
   - `--holdout-state=game-over` — board with no moves left, game-over overlay shown.
   - `--holdout-state=near-best` — one move away from a new best score.
   - `--holdout-state=undo-ready` — at least one move made, undo available.
2. **Strictly external tests.** Hidden XCUITests stay outside the app repo and launch the installed app only through `XCUIApplication(bundleIdentifier:)`. They may pass only `launchArguments` declared in `sealedLaunchStates`; the runner rejects (fails closed) any scenario that uses an undeclared argument.
3. **Release-safety gate.** Because launch-argument state hooks are exactly the kind of test-only shortcut Idea #002 warns about, `runner-ios` verifies that the app's sealed launch handler is compiled only under `#if DEBUG`:
   - **Static check (required):** find the handler that reads the declared `--holdout-state=` arguments in the app's Swift sources and confirm every read and every state-seeding branch sits inside a `#if DEBUG` block (accounting for nested conditionals and `#else`). Fail if the handler is missing its guard, or if an argument is read outside it.
   - **Release build / symbol check (optional, recommended before release):** build the scheme with the `Release` configuration and confirm the compiled binary does not contain the sealed-state argument strings or handler symbols (for example via `strings` / `nm`), and that a Release build ignores the argument.
   - A failing release-safety check fails the holdout run, so a debug state backdoor can never ship to the App Store or a Release build.

### Part 3 — Verification Ladder Fit

Each rung is cheaper than the next and catches a different class of mistake:

1. **Headless logic checks during tight agent loops.** Pure game logic in a Swift package runs with `swift test` in milliseconds, with no Simulator. Agents run these freely while iterating.
2. **Selective Simulator holdouts on feature iteration.** `holdout-ios run --changed-only --base-ref main` runs only the hidden scenarios for the features the diff touches (or falls back to full), optionally jumping to the needed state with a declared sealed launch state.
3. **Full Simulator holdout suite before merge or release.** `holdout-ios run --full` runs every hidden scenario, and the release-safety gate confirms no sealed launch handler ships in Release.

## Architecture

```mermaid
flowchart TD
    LOOP["Agent iteration loop"] --> UNIT["swift test<br/>headless logic package"]
    UNIT --> SEL["runner-ios --changed-only<br/>--base-ref main"]
    SEL --> DIFF["git diff vs base ref"]
    DIFF --> MAP{"All changed files mapped<br/>and none shared/config?"}
    MAP -->|"yes"| PICK["Pick scenarios by<br/>feature tags"]
    MAP -->|"no, or --full"| ALL["Run full hidden suite"]
    PICK --> GATE["Release-safety check<br/>sealed launch handler under #if DEBUG"]
    ALL --> GATE
    GATE --> SIM["External XCUITest on Simulator<br/>XCUIApplication(bundleIdentifier:)"]
    SIM --> REP["Redacted report<br/>feature buckets + pass/fail counts"]
    REP --> MERGE["Before merge / release:<br/>runner-ios --full"]
```

Components:

- **Config parser (`runner-ios/src/config.ts`).** Accepts optional `featureMap` and `sealedLaunchStates` alongside the existing fields; validates shapes and rejects unknown keys inside them. Repos without these keys behave exactly as in `v0.2.0`.
- **Change Selector.** Computes changed files against `--base-ref`, matches them against `featureMap` globs, and returns either a set of scenario tags or a full-run fallback with a generic reason.
- **Scenario Filter.** Reads tags or name prefixes from the hidden `manifest.yml` and passes only matching scenarios to `xcodebuild test` (for example with `-only-testing`), inside the isolated `0700` temp directory.
- **Sealed Launch Validator.** Checks hidden scenarios use only declared launch arguments.
- **Release-Safety Checker.** Static `#if DEBUG` guard check plus the optional Release build / symbol check.
- **Redacted Reporter.** Adds the run mode (full, selective, or fallback), the feature buckets that ran, and pass/fail counts, while keeping the existing redaction of hidden source and paths.

## Example: MyApp, a sample puzzle game

```yaml
platform: ios
scheme: MyApp
project: MyApp.xcodeproj
bundleId: com.example.MyApp
simulatorDevice: iPhone 18 Pro
iosVersion: latest

accessibilityContract:
  board: 4x4 playable game board that accepts swipe gestures
  score: Current run score value
  best: Lifetime best score value
  undo: Button that reverts the last move when available
  intro: First-launch scoring rules overlay
  report: Game-over summary overlay when no moves remain
  # ...remaining public identifiers unchanged

featureMap:
  shared:
    paths:
      - "MyApp/MyAppEngine.swift"
      - "MyApp/MyAppModel.swift"
      - "MyApp/MyApp.swift"
  board:
    paths: ["MyApp/ContentView.swift"]
    scenarios: ["board"]
  intro:
    paths: ["MyApp/ContentView.swift"]
    scenarios: ["intro"]
  undo:
    paths: ["MyApp/ContentView.swift", "MyApp/MyAppModel.swift"]
    scenarios: ["undo"]
  game-over:
    paths: ["MyApp/ContentView.swift"]
    scenarios: ["game-over"]
  audio-haptics:
    paths: ["MyApp/MyAppSound.swift", "MyApp/MyAppHaptics.swift", "MyApp/Sounds/**"]
    scenarios: ["audio-haptics"]
  game-center:
    paths: ["MyApp/MyAppGameCenter.swift"]
    scenarios: ["game-center"]

sealedLaunchStates:
  skip-intro:
    argument: "--holdout-state=skip-intro"
    description: First-launch scoring intro already dismissed
  game-over:
    argument: "--holdout-state=game-over"
    description: Board with no moves left and the game-over report overlay shown
  near-best:
    argument: "--holdout-state=near-best"
    description: One move away from beating the lifetime best score
  undo-ready:
    argument: "--holdout-state=undo-ready"
    description: At least one move made so undo is available
```

Example runs on a cloud Mac:

```bash
# Feature iteration: only the buckets touched since main (falls back to full if unsure)
npm run local --prefix ~/factory/runner-ios -- --target ../MyApp --scenarios-dir ~/holdouts/myapp --changed-only --base-ref main

# Merge / release gate: every hidden scenario, plus the release-safety check
npm run local --prefix ~/factory/runner-ios -- --target ../MyApp --scenarios-dir ~/holdouts/myapp --full
```

## Inspiration

The Feature Map and DEBUG-only Sealed Launch patterns are borrowed from NatashaTheRobot's Swift Verification Series post, ["Swift Testing: Control Your Agents or You'll Be Sorry!"](https://x.com/NatashaTheRobot/status/2135392272988741806). Thanks to Natasha for the ideas.

## Scope

- Optional `featureMap` and `sealedLaunchStates` in `holdout.config.yml`, parsed and validated by `runner-ios`.
- `--changed-only`, `--base-ref <ref>`, and `--full` flags in local macOS mode and the GitHub Action.
- Safe fallback to the full suite, and redacted reporting of buckets and counts.
- Sealed launch argument allow-list for hidden scenarios.
- Release-safety gate: static `#if DEBUG` check, plus optional Release build / symbol check.
- A real app as the first consumer: add the two config blocks, a `#if DEBUG` sealed launch handler, and tags in its hidden manifest.

## Non-goals (Out of scope)

- Not a replacement for the full holdout suite at merge or release; selective runs are for iteration only.
- Not a replacement for the repo's own unit tests or `swift test` logic packages.
- Not a way for the coding agent to choose which scenarios run; selection comes only from the maintainer-owned `featureMap` and the git diff, and config changes stay CODEOWNERS-protected.
- Not sealed launch states in Release or App Store builds; they exist only under `#if DEBUG`.
- Not automatic generation of feature maps, tags, or hidden scenarios.

## Acceptance Criteria

This idea is verified when all of these hold:

- [ ] **Backward compatible:** A repo without `featureMap` / `sealedLaunchStates`, and any run without `--changed-only`, behaves exactly as `runner-ios` `v0.2.0`.
- [ ] **Selective run:** Given MyApp with a `featureMap` and a diff that touches only `MyApp/MyAppSound.swift`, when `--changed-only` runs, then only the `audio-haptics` scenarios execute and the report lists that bucket with its pass/fail counts.
- [ ] **Fallback on unmapped change:** Given a diff that touches a file matching no glob, when `--changed-only` runs, then the full suite runs and the report says it fell back to full.
- [ ] **Fallback on shared or config change:** Given a diff that touches `MyApp/MyAppEngine.swift`, `holdout.config.yml`, or `MyApp.xcodeproj/**`, when `--changed-only` runs, then the full suite runs.
- [ ] **`--full` wins:** Given `--full` (alone or with `--changed-only`), every hidden scenario runs.
- [ ] **Zero leakage:** Selective, fallback, and full reports and stdout contain zero substrings of hidden scenario source, hidden file paths, or the hidden manifest.
- [ ] **Sealed launch works in Debug:** A hidden external XCUITest that launches MyApp by `bundleIdentifier` with `--holdout-state=game-over` sees the game-over report overlay without playing a full game.
- [ ] **Undeclared arguments rejected:** A hidden scenario passing a launch argument not declared in `sealedLaunchStates` fails the run.
- [ ] **Release-safety gate:** Given a sealed launch handler that is not guarded by `#if DEBUG`, the holdout run FAILS; given a correctly guarded handler, it passes, and the optional Release build check finds no sealed-state strings or symbols in the Release binary.
- [ ] **Cheat detection preserved:** A seeded shortcut that passes the repo's own tests still fails the full holdout suite.
- [ ] **Live consumer proof:** A real app runs green on a cloud Mac in both `--changed-only` and `--full` modes, with timings recorded for each.

## Implementation Plan

1. **Config:** extend `IosHoldoutConfig` and `config.ts` with validated optional `featureMap` and `sealedLaunchStates`; add unit tests for valid, missing, and malformed blocks.
2. **CLI:** add `--changed-only`, `--base-ref`, and `--full` to `cli-args.ts`, defaulting `--base-ref` to `main` and reusing the tamper check's base-ref resolution.
3. **Change Selector:** implement glob matching, the `shared` bucket, protected config/project paths, and every fallback condition, with unit tests per condition.
4. **Scenario Filter:** read tags or prefixes from the hidden `manifest.yml` and limit `xcodebuild test` to the selected scenarios.
5. **Sealed Launch Validator:** reject hidden scenarios that use undeclared launch arguments.
6. **Release-Safety Checker:** static `#if DEBUG` guard scan, then the optional Release build / symbol check.
7. **Reporter:** add run mode, buckets, and counts while keeping existing redaction; add a leakage test for selective reports.
8. **First consumer:** add the config blocks and a `#if DEBUG` sealed launch handler on a clean branch, tag its hidden scenarios, and run `--changed-only` and `--full` on a cloud Mac.
9. **Docs:** document the new keys and flags in `docs/holdout-ios.md` and `runner-ios/README.md`.

## Demo Script Outline (X post, 20–30s)

1. **0:00–0:06 — The slow loop:** A small sound-toggle edit triggers every hidden Simulator scenario. Caption: *"Every tiny edit ran the whole hidden suite."*
2. **0:06–0:14 — Selective run:** `--changed-only` runs just the `audio-haptics` bucket; the report shows the bucket and pass/fail counts, nothing hidden. Caption: *"Now it only runs the hidden checks for what changed."*
3. **0:14–0:22 — Sealed launch:** A hidden test launches with `--holdout-state=game-over` and lands straight on the game-over overlay. Caption: *"Hidden UI tests jump straight to the state they check — Debug only."*
4. **0:22–0:28 — Full gate:** `--full` before merge, all green, Release check clean. Caption: *"Fast while iterating, full before merge."*

## Ship Log Links

- (To be added as implementation starts.)
