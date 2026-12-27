import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadIosHoldoutConfig, loadScenarioManifest } from "../src/config.js";
import {
  classifyChangedFile,
  filterScenariosByLabels,
  listChangedFiles,
  manifestHasTags,
  matchesGlob,
  selectFeaturesForChanges,
  FALLBACK_REASONS,
} from "../src/selector.js";
import { buildOnlyTestingArgs } from "../src/scenario-filter.js";
import { validateSealedLaunchArguments } from "../src/sealed-launch.js";
import { checkSealedLaunchGuards, scanReleaseBinaries } from "../src/release-safety.js";
import { parseArgs, resolveRunOptions } from "../src/cli-args.js";
import type { FeatureMap } from "../src/types.js";
import { execFileSync } from "node:child_process";

function tmp(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeConfig(dir: string, extra: string): void {
  fs.writeFileSync(
    path.join(dir, "holdout.config.yml"),
    "scheme: MyApp\nproject: MyApp.xcodeproj\nbundleId: com.example.MyApp\n" + extra,
  );
}

const APP_MAP = `featureMap:
  shared:
    paths:
      - "MyApp/MyAppEngine.swift"
      - "MyApp/MyAppModel.swift"
      - "MyApp/MyApp.swift"
  board:
    paths: ["MyApp/ContentView.swift"]
    scenarios: ["board"]
  audio-haptics:
    paths: ["MyApp/MyAppSound.swift", "MyApp/MyAppHaptics.swift", "MyApp/Sounds/**"]
    scenarios: ["audio-haptics"]
sealedLaunchStates:
  game-over:
    argument: "--holdout-state=game-over"
    description: Game over
  undo-ready:
    argument: "--holdout-state=undo-ready"
`;

test("config parses optional featureMap and sealedLaunchStates", () => {
  const dir = tmp("cfg-fm-");
  try {
    writeConfig(dir, APP_MAP);
    const cfg = loadIosHoldoutConfig(dir);
    assert.deepEqual(cfg.featureMap?.shared, [
      "MyApp/MyAppEngine.swift",
      "MyApp/MyAppModel.swift",
      "MyApp/MyApp.swift",
    ]);
    assert.deepEqual(cfg.featureMap?.features["audio-haptics"], {
      paths: ["MyApp/MyAppSound.swift", "MyApp/MyAppHaptics.swift", "MyApp/Sounds/**"],
      scenarios: ["audio-haptics"],
    });
    assert.equal(cfg.sealedLaunchStates?.["game-over"].argument, "--holdout-state=game-over");
    assert.equal(cfg.sealedLaunchStates?.["undo-ready"].description, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("config without new keys is unchanged (backward compatible)", () => {
  const dir = tmp("cfg-plain-");
  try {
    writeConfig(dir, "");
    const cfg = loadIosHoldoutConfig(dir);
    assert.equal(cfg.featureMap, undefined);
    assert.equal(cfg.sealedLaunchStates, undefined);
    assert.equal(cfg.releaseSafety, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("config accepts tags/prefixes aliases in feature entries", () => {
  const dir = tmp("cfg-alias-");
  try {
    writeConfig(dir, "featureMap:\n  undo:\n    paths: [A.swift]\n    tags: [undo]\n    prefixes: [testUndo]\n");
    const cfg = loadIosHoldoutConfig(dir);
    assert.deepEqual(cfg.featureMap?.features.undo.scenarios, ["undo", "testUndo"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("config rejects malformed featureMap and sealedLaunchStates", () => {
  const cases: Array<[string, RegExp]> = [
    ["featureMap: [a, b]\n", /featureMap/],
    ["featureMap:\n  board: nope\n", /featureMap\.board/],
    ["featureMap:\n  board:\n    paths: [1]\n", /paths/],
    ["featureMap:\n  board:\n    paths: [A.swift]\n    bogus: 1\n", /unknown key "bogus"/],
    ["featureMap:\n  shared:\n    paths: [A.swift]\n    core: [x]\n", /unknown key "core"/],
    ["sealedLaunchStates: [x]\n", /sealedLaunchStates/],
    ["sealedLaunchStates:\n  a:\n    argument: no-dashes\n", /launch argument/],
    ["sealedLaunchStates:\n  a:\n    arg: \"--x\"\n", /unknown key "arg"/],
    ["sealedLaunchStates:\n  a:\n    argument: \"--x=1\"\n  b:\n    argument: \"--x=1\"\n", /declared twice/],
    ["releaseSafety:\n  nope: true\n", /unknown key "nope"/],
  ];
  for (const [extra, re] of cases) {
    const dir = tmp("cfg-bad-");
    try {
      writeConfig(dir, extra);
      assert.throws(() => loadIosHoldoutConfig(dir), re, extra);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("manifest reads scenario tags (per entry and top-level)", () => {
  const dir = tmp("manifest-tags-");
  try {
    fs.writeFileSync(
      path.join(dir, "manifest.yml"),
      [
        "scenarios:",
        "  testSoundToggle:",
        "    name: sound-toggle",
        "    tags: [audio-haptics]",
        "  testUndoLastMove:",
        "    name: undo",
        "tags:",
        "  testUndoLastMove: [undo]",
        "",
      ].join("\n"),
    );
    const m = loadScenarioManifest(dir);
    assert.deepEqual(m.scenarios.testSoundToggle.tags, ["audio-haptics"]);
    assert.deepEqual(m.scenarios.testUndoLastMove.tags, ["undo"]);
    assert.equal(manifestHasTags(m), true);
    assert.equal(manifestHasTags({ scheme: "x", scenarios: { a: { name: "a", observable_failure: "b" } } }), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI flags: --no-full needs --changed-only and excludes --full", () => {
  const resolve = (...args: string[]) => resolveRunOptions(parseArgs(["run", ...args]).flags, {}, "/w").options;
  assert.equal(resolve("--changed-only").noFull, false);
  assert.equal(resolve("--changed-only", "--no-full").noFull, true);
  assert.throws(() => resolve("--no-full"), /only works with --changed-only/);
  assert.throws(() => resolve("--changed-only", "--no-full", "--full"), /not both/);
});

test("CLI flags: --changed-only, --base-ref default main, --full", () => {
  const a = resolveRunOptions(parseArgs(["run", "--changed-only"]).flags, {}, "/w");
  assert.equal(a.options.changedOnly, true);
  assert.equal(a.options.selectionBaseRef, "main");
  assert.equal(a.options.full, false);
  const b = resolveRunOptions(parseArgs(["run", "--changed-only", "--base-ref", "develop"]).flags, {}, "/w");
  assert.equal(b.options.selectionBaseRef, "develop");
  const c = resolveRunOptions(parseArgs(["run", "--changed-only", "--base-ref=origin/main", "--full"]).flags, {}, "/w");
  assert.equal(c.options.full, true);
  assert.equal(c.options.selectionBaseRef, "origin/main");
  const d = resolveRunOptions(parseArgs(["run"]).flags, {}, "/w");
  assert.equal(d.options.changedOnly, false);
  assert.equal(d.options.full, false);
  assert.throws(() => resolveRunOptions(parseArgs(["run", "--changed-only", "--base-ref"]).flags, {}, "/w"), /--base-ref requires/);
});

test("glob matching supports **, *, ?, directories, and target prefixes", () => {
  assert.equal(matchesGlob("MyApp/MyAppSound.swift", "MyApp/MyAppSound.swift"), true);
  assert.equal(matchesGlob("MyApp/Sounds/click.caf", "MyApp/Sounds/**"), true);
  assert.equal(matchesGlob("MyApp/Sounds/a/b.caf", "MyApp/Sounds/**"), true);
  assert.equal(matchesGlob("MyApp/MyAppSound.swift", "MyApp/*.swift"), true);
  assert.equal(matchesGlob("MyApp/Sub/MyAppSound.swift", "MyApp/*.swift"), false);
  assert.equal(matchesGlob("MyApp/Sub/MyAppSound.swift", "MyApp/**/*.swift"), true);
  assert.equal(matchesGlob("MyApp/MyAppSound.swift", "**/*.swift"), true);
  assert.equal(matchesGlob("Info.plist", "*.plist"), true);
  assert.equal(matchesGlob("App/Info.plist", "*.plist"), true);
  assert.equal(matchesGlob("MyApp/MyApp/MyAppSound.swift", "MyApp/MyAppSound.swift", "MyApp"), true);
  assert.equal(matchesGlob("MyApp/MyAppSoundX.swift", "MyApp/MyAppSound.swift"), false);
  assert.equal(matchesGlob("MyApp/A1.swift", "MyApp/A?.swift"), true);
});

const MAP: FeatureMap = {
  shared: ["MyApp/MyAppEngine.swift", "MyApp/MyAppModel.swift"],
  features: {
    board: { paths: ["MyApp/ContentView.swift"], scenarios: ["board"] },
    undo: { paths: ["MyApp/ContentView.swift"], scenarios: ["undo"] },
    "audio-haptics": { paths: ["MyApp/MyAppSound.swift", "MyApp/Sounds/**"], scenarios: ["audio-haptics"] },
  },
};

test("selector: sound-only change selects audio-haptics", () => {
  const sel = selectFeaturesForChanges(["MyApp/MyAppSound.swift"], MAP);
  assert.equal(sel.full, false);
  assert.deepEqual(sel.buckets, ["audio-haptics"]);
  assert.deepEqual(sel.labels, ["audio-haptics"]);
});

test("selector: one file in several features selects all of them", () => {
  const sel = selectFeaturesForChanges(["MyApp/ContentView.swift"], MAP);
  assert.deepEqual(sel.buckets, ["board", "undo"]);
});

test("selector falls back on unmapped change", () => {
  const sel = selectFeaturesForChanges(["MyApp/MyAppSound.swift", "README.md"], MAP);
  assert.equal(sel.full, true);
  assert.equal(sel.reason, FALLBACK_REASONS.unmapped);
});

test("selector falls back on shared change", () => {
  assert.equal(selectFeaturesForChanges(["MyApp/MyAppEngine.swift"], MAP).reason, FALLBACK_REASONS.shared);
});

test("selector falls back on protected config/project/runner paths", () => {
  for (const file of [
    "holdout.config.yml",
    "MyApp.xcodeproj/project.pbxproj",
    "MyApp.xcworkspace/contents.xcworkspacedata",
    "project.yml",
    "Package.swift",
    "Package.resolved",
    "MyApp/MyApp.entitlements",
    "Config/Release.xcconfig",
    "runner-ios/src/run.ts",
  ]) {
    const sel = selectFeaturesForChanges([file], MAP);
    assert.equal(sel.full, true, file);
    assert.equal(sel.reason, FALLBACK_REASONS.protected, file);
    assert.equal(classifyChangedFile(file, MAP).kind, "protected", file);
  }
});

test("selector falls back when there is no featureMap", () => {
  assert.equal(selectFeaturesForChanges(["a.swift"], undefined).reason, FALLBACK_REASONS.noFeatureMap);
});

test("selector falls back when no files changed", () => {
  assert.equal(selectFeaturesForChanges([], MAP).reason, FALLBACK_REASONS.zeroScenarios);
});

test("scenario filter matches tags and name prefixes", () => {
  const manifest = {
    scheme: "H",
    scenarios: {
      testSoundToggle: { name: "sound-toggle", observable_failure: "x", tags: ["audio-haptics"] },
      testUndoLastMove: { name: "undo-last", observable_failure: "x", tags: ["undo"] },
      testBoardSwipe: { name: "board-swipe", observable_failure: "x" },
    },
  };
  assert.deepEqual(filterScenariosByLabels(manifest, ["audio-haptics"]), ["testSoundToggle"]);
  assert.deepEqual(filterScenariosByLabels(manifest, ["board"]), ["testBoardSwipe"]);
  assert.deepEqual(filterScenariosByLabels(manifest, ["testUndo"]), ["testUndoLastMove"]);
  assert.deepEqual(filterScenariosByLabels(manifest, ["nothing"]), []);
});

test("only-testing identifiers come from the hidden sources' class names", () => {
  const dir = tmp("only-");
  try {
    fs.mkdirSync(path.join(dir, "Sources"));
    fs.writeFileSync(
      path.join(dir, "Sources", "H.swift"),
      "import XCTest\nfinal class MyAppHoldoutUITests: XCTestCase {\n  func testSoundToggle() {}\n}\n",
    );
    const manifest = { scheme: "H", testTarget: "HoldoutUITests", scenarios: { testSoundToggle: { name: "s", observable_failure: "x" } } };
    assert.deepEqual(buildOnlyTestingArgs(["testSoundToggle"], manifest, dir), [
      "-only-testing:HoldoutUITests/MyAppHoldoutUITests/testSoundToggle",
    ]);
    assert.equal(buildOnlyTestingArgs(["testMissing"], manifest, dir), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("listChangedFiles sees commits, working tree, and untracked files; reports bad base refs", async () => {
  const dir = tmp("git-sel-");
  const g = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
  try {
    g("init", "-q", "-b", "main");
    g("config", "user.email", "t@example.com");
    g("config", "user.name", "t");
    fs.writeFileSync(path.join(dir, "a.swift"), "a");
    g("add", ".");
    g("commit", "-q", "-m", "base");
    g("checkout", "-q", "-b", "work");
    fs.writeFileSync(path.join(dir, "a.swift"), "b");
    g("commit", "-qam", "edit");
    fs.writeFileSync(path.join(dir, "c.swift"), "c");
    const res = await listChangedFiles(dir, "main");
    assert.equal(res.ok, true);
    assert.deepEqual(res.files.sort(), ["a.swift", "c.swift"]);
    const bad = await listChangedFiles(dir, "does-not-exist");
    assert.equal(bad.ok, false);
    assert.equal(bad.error, "base-ref");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("listChangedFiles reports diff error outside a git repo", async () => {
  const dir = tmp("nogit-");
  try {
    const res = await listChangedFiles(dir, "main");
    assert.equal(res.ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const STATES = {
  "game-over": { argument: "--holdout-state=game-over" },
  "undo-ready": { argument: "--holdout-state=undo-ready" },
};

test("sealed launch validator accepts declared arguments and rejects undeclared ones", () => {
  const dir = tmp("sealed-");
  try {
    const file = path.join(dir, "T.swift");
    fs.writeFileSync(file, 'let app = XCUIApplication(bundleIdentifier: id)\napp.launchArguments = ["--holdout-state=game-over"]\n');
    assert.equal(validateSealedLaunchArguments(dir, STATES).ok, true);
    fs.writeFileSync(file, 'app.launchArguments = [\n  "--holdout-state=secret-debug",\n]\n');
    assert.equal(validateSealedLaunchArguments(dir, STATES).ok, false);
    fs.writeFileSync(file, 'app.launchArguments += ["-AppleLanguages", "(en)"]\n');
    assert.equal(validateSealedLaunchArguments(dir, STATES).ok, false, "undeclared other args rejected when states declared");
    fs.writeFileSync(file, 'app.launchArguments = ["--holdout-state=game-over"]\n');
    assert.equal(validateSealedLaunchArguments(dir, undefined).ok, false, "sealed args without declaration are rejected");
    fs.writeFileSync(file, 'app.launchArguments = ["--holdout-state=game-over"]\n');
    assert.equal(validateSealedLaunchArguments(dir, undefined).ok, false, "sealed args without any declaration are rejected");
    fs.writeFileSync(file, 'app.launchArguments = ["-AppleLanguages"]\n');
    assert.equal(validateSealedLaunchArguments(dir, undefined).ok, true, "non-sealed args fine when nothing declared");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function guardResult(source: string) {
  const dir = tmp("guard-");
  try {
    fs.mkdirSync(path.join(dir, "MyApp"));
    fs.writeFileSync(path.join(dir, "MyApp", "Sealed.swift"), source);
    return checkSealedLaunchGuards(dir, STATES);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("release-safety static scan passes a correctly #if DEBUG guarded handler", () => {
  const r = guardResult(`import Foundation
#if DEBUG
enum SealedLaunch {
  static func apply() {
    let args = ProcessInfo.processInfo.arguments
    if args.contains("--holdout-state=game-over") { seedGameOver() }
    #if targetEnvironment(simulator)
    if args.contains("--holdout-state=undo-ready") { seedUndo() }
    #endif
  }
}
#endif
`);
  assert.equal(r.passed, true, r.observable);
});

test("release-safety static scan fails an unguarded handler", () => {
  const r = guardResult(`enum SealedLaunch {
  static func apply() {
    if ProcessInfo.processInfo.arguments.contains("--holdout-state=game-over") { seedGameOver() }
  }
}
`);
  assert.equal(r.passed, false);
  assert.equal(r.unguardedReferences, 1);
});

test("release-safety static scan fails reads in the #else of #if DEBUG", () => {
  const r = guardResult(`#if DEBUG
let a = 1
#else
let b = "--holdout-state=game-over"
#endif
`);
  assert.equal(r.passed, false);
});

test("release-safety static scan passes the #else of #if !DEBUG", () => {
  const r = guardResult(`#if !DEBUG
let a = 1
#else
let b = "--holdout-state=game-over"
#endif
`);
  assert.equal(r.passed, true, r.observable);
});

test("release-safety static scan handles #elseif DEBUG and ignores comments", () => {
  assert.equal(guardResult(`#if os(macOS)
let a = 1
#elseif DEBUG
let b = "--holdout-state=game-over"
#endif
`).passed, true);
  assert.equal(guardResult(`#if DEBUG
let a = 1
#elseif os(macOS)
let b = "--holdout-state=game-over"
#endif
`).passed, false);
  assert.equal(guardResult(`// "--holdout-state=game-over" only in a comment
#if DEBUG
let b = "--holdout-state=undo-ready"
#endif
`).passed, true);
});

test("release-safety static scan fails after #endif closes the guard", () => {
  const r = guardResult(`#if DEBUG
let a = "--holdout-state=game-over"
#endif
let b = "--holdout-state=undo-ready"
`);
  assert.equal(r.passed, false);
});

test("release-safety static scan fails when declared states have no handler", () => {
  const r = guardResult("let a = 1\n");
  assert.equal(r.passed, false);
  assert.match(r.observable, /no DEBUG-guarded handler/);
});

test("release-safety is a no-op when no sealed states are declared", () => {
  assert.equal(checkSealedLaunchGuards("/nonexistent", undefined).passed, true);
});

test("release binary scan finds sealed strings", () => {
  assert.equal(scanReleaseBinaries({ binaries: [Buffer.from("xx--holdout-state=game-overyy")], states: STATES }).passed, false);
  assert.equal(scanReleaseBinaries({ binaries: [Buffer.from("clean binary")], states: STATES }).passed, true);
});
