import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runIosHoldout, type RunDeps, type RunIosHoldoutOptions } from "../src/run.js";

const HIDDEN_SOURCE_LINE = 'XCTAssertEqual(app.staticTexts["HiddenGameOverSecretText"].label, "HiddenGameOverSecretText")';
const HIDDEN_FILE = "HiddenScenarioSources.swift";
const HIDDEN_MANIFEST_NOTE = "hidden-manifest-internal-note-xyz";

interface H {
  root: string;
  repo: string;
  scenarios: string;
  testArgs: string[][];
  builds: string[][];
  options: RunIosHoldoutOptions;
  deps: Partial<RunDeps>;
  git: (...a: string[]) => void;
  cleanup: () => void;
}

function setup(opts: { featureMap?: boolean; tags?: boolean; sealed?: boolean; handler?: string; scenarioArgs?: string } = {}): H {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sel-run-"));
  const repo = path.join(root, "MyApp");
  const scenarios = path.join(root, "private-holdouts");
  fs.mkdirSync(path.join(repo, "MyApp.xcodeproj"), { recursive: true });
  fs.mkdirSync(path.join(repo, "MyApp", "Sounds"), { recursive: true });
  for (const f of ["MyAppEngine.swift", "MyAppModel.swift", "MyApp.swift", "ContentView.swift", "MyAppSound.swift"]) {
    fs.writeFileSync(path.join(repo, "MyApp", f), "// " + f + "\n");
  }
  let cfg = "scheme: MyApp\nproject: MyApp.xcodeproj\nbundleId: com.example.MyApp\nsimulatorDevice: iPhone 18 Pro\n";
  if (opts.featureMap !== false) {
    cfg += [
      "featureMap:",
      "  shared:",
      "    paths: [\"MyApp/MyAppEngine.swift\", \"MyApp/MyAppModel.swift\", \"MyApp/MyApp.swift\"]",
      "  board:",
      "    paths: [\"MyApp/ContentView.swift\"]",
      "    scenarios: [\"board\"]",
      "  audio-haptics:",
      "    paths: [\"MyApp/MyAppSound.swift\", \"MyApp/Sounds/**\"]",
      "    scenarios: [\"audio-haptics\"]",
      "",
    ].join("\n");
  }
  if (opts.sealed) {
    cfg += 'sealedLaunchStates:\n  game-over:\n    argument: "--holdout-state=game-over"\n';
  }
  fs.writeFileSync(path.join(repo, "holdout.config.yml"), cfg);
  if (opts.handler !== undefined) fs.writeFileSync(path.join(repo, "MyApp", "SealedLaunch.swift"), opts.handler);

  fs.mkdirSync(path.join(scenarios, "Sources"), { recursive: true });
  fs.mkdirSync(path.join(scenarios, "HoldoutUITests.xcodeproj"), { recursive: true });
  const tag = (t: string) => (opts.tags === false ? "" : `    tags: [${t}]\n`);
  fs.writeFileSync(
    path.join(scenarios, "manifest.yml"),
    "project: HoldoutUITests.xcodeproj\nscheme: HoldoutUITests\n" +
      `# ${HIDDEN_MANIFEST_NOTE}\n` +
      "scenarios:\n" +
      "  testSoundToggle:\n    name: sound-toggle\n    observable_failure: sound did not toggle\n" + tag("audio-haptics") +
      "  testBoardSwipe:\n    name: board-swipe\n    observable_failure: swipe failed\n" + tag("board") +
      "  testGameOver:\n    name: game-over-report\n    observable_failure: report missing\n" + tag("board"),
  );
  const launch = opts.scenarioArgs ? `app.launchArguments = ["${opts.scenarioArgs}"]\n` : "";
  fs.writeFileSync(
    path.join(scenarios, "Sources", HIDDEN_FILE),
    "import XCTest\nfinal class HoldoutUITests: XCTestCase {\n" +
      `  func testSoundToggle() { let app = XCUIApplication(bundleIdentifier: "x"); ${launch}${HIDDEN_SOURCE_LINE} }\n` +
      "  func testBoardSwipe() {}\n  func testGameOver() {}\n}\n",
  );

  const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "t");
  git("add", ".");
  git("commit", "-q", "-m", "base");

  const testArgs: string[][] = [];
  const builds: string[][] = [];
  const deps: Partial<RunDeps> = {
    preflight: async () => undefined,
    discoverSimulator: async (device) => ({ udid: "U", name: device, runtime: "iOS" }),
    bootSimulator: async () => undefined,
    installApp: async () => undefined,
    teardownSimulator: async () => undefined,
    runCommand: async (_cmd, args) => {
      const dd = args[args.indexOf("-derivedDataPath") + 1];
      if (args[0] === "build") {
        builds.push(args);
        const release = args.includes("Release");
        const dir = path.join(dd, "Build", "Products", release ? "Release-iphonesimulator" : "Debug-iphonesimulator", "MyApp.app");
        fs.mkdirSync(dir, { recursive: true });
        if (release) fs.writeFileSync(path.join(dir, "MyApp"), Buffer.from("release binary"));
      }
      if (args[0] === "test") testArgs.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    readXcresultOutcomes: async () => [{ name: "sound-toggle", passed: true, observable: "" }],
  };
  const options: RunIosHoldoutOptions = { local: true, targetDir: repo, repoDir: repo, scenariosLocalDir: scenarios, deps };
  return { root, repo, scenarios, testArgs, builds, options, deps, git, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

const onlyTesting = (args: string[]) => args.filter((a) => a.startsWith("-only-testing:"));

test("default run (no flags) runs the full suite and keeps v0.2.0 output", async () => {
  const h = setup();
  try {
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    const r = await runIosHoldout(h.options);
    assert.deepEqual(onlyTesting(h.testArgs[0]), []);
    assert.equal(r.report.selection?.requested, "default");
    assert.doesNotMatch(r.cliText, /Run mode/);
    assert.doesNotMatch(r.prCommentMd, /Run mode/);
    assert.match(r.cliText, /1 scenario passed/);
  } finally {
    h.cleanup();
  }
});

test("--changed-only with a sound-only change runs only the audio-haptics bucket", async () => {
  const h = setup();
  try {
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    const r = await runIosHoldout({ ...h.options, changedOnly: true, selectionBaseRef: "main" });
    assert.deepEqual(onlyTesting(h.testArgs[0]), ["-only-testing:HoldoutUITests/HoldoutUITests/testSoundToggle"]);
    assert.equal(r.report.selection?.mode, "selective");
    assert.deepEqual(r.report.selection?.buckets, ["audio-haptics"]);
    assert.match(r.cliText, /Run mode: selective/);
    assert.match(r.cliText, /Feature buckets: audio-haptics/);
    assert.match(r.cliText, /Scenarios selected: 1 of 3/);
    assert.match(r.prCommentMd, /\*\*Feature buckets:\*\* audio-haptics/);
    assert.equal(r.report.passed, true);
  } finally {
    h.cleanup();
  }
});

test("--changed-only sees committed changes on the branch", async () => {
  const h = setup();
  try {
    h.git("checkout", "-q", "-b", "feature");
    fs.writeFileSync(path.join(h.repo, "MyApp", "Sounds", "click.txt"), "x");
    h.git("add", ".");
    h.git("commit", "-q", "-m", "sound asset");
    const r = await runIosHoldout({ ...h.options, changedOnly: true });
    assert.equal(r.report.selection?.mode, "selective");
    assert.deepEqual(r.report.selection?.buckets, ["audio-haptics"]);
  } finally {
    h.cleanup();
  }
});

async function expectFallback(h: H, reason: RegExp, extra: Partial<RunIosHoldoutOptions> = {}) {
  const r = await runIosHoldout({ ...h.options, changedOnly: true, ...extra });
  assert.deepEqual(onlyTesting(h.testArgs[0]), [], "full suite runs");
  assert.equal(r.report.selection?.mode, "fallback");
  assert.match(r.cliText, /selective run fell back to full: /);
  assert.match(r.report.selection?.fallbackReason ?? "", reason);
  return r;
}

test("fallback: unmapped change", async () => {
  const h = setup();
  try {
    fs.writeFileSync(path.join(h.repo, "README.md"), "x");
    await expectFallback(h, /unmapped change/);
  } finally {
    h.cleanup();
  }
});

test("fallback: shared change", async () => {
  const h = setup();
  try {
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppEngine.swift"), "// edit\n");
    await expectFallback(h, /shared or protected change/);
  } finally {
    h.cleanup();
  }
});

test("fallback: protected config and project changes", async () => {
  for (const edit of ["config", "project"]) {
    const h = setup();
    try {
      if (edit === "config") fs.appendFileSync(path.join(h.repo, "holdout.config.yml"), "iosVersion: latest\n");
      else fs.writeFileSync(path.join(h.repo, "MyApp.xcodeproj", "project.pbxproj"), "// x\n");
      await expectFallback(h, /shared or protected change/);
    } finally {
      h.cleanup();
    }
  }
});

test("fallback: no featureMap", async () => {
  const h = setup({ featureMap: false });
  try {
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    await expectFallback(h, /no feature map/);
  } finally {
    h.cleanup();
  }
});

test("fallback: manifest has no tags", async () => {
  const h = setup({ tags: false });
  try {
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    await expectFallback(h, /manifest has no tags/);
  } finally {
    h.cleanup();
  }
});

test("fallback: selected bucket matches zero scenarios", async () => {
  const h = setup();
  try {
    const cfg = path.join(h.repo, "holdout.config.yml");
    fs.writeFileSync(cfg, fs.readFileSync(cfg, "utf8").replace('scenarios: ["audio-haptics"]', 'scenarios: ["nonexistent-bucket"]'));
    h.git("commit", "-qam", "map");
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    await expectFallback(h, /no matching scenarios/);
  } finally {
    h.cleanup();
  }
});

test("fallback: unresolvable --base-ref", async () => {
  const h = setup();
  try {
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    await expectFallback(h, /base ref unavailable/, { selectionBaseRef: "no-such-ref" });
  } finally {
    h.cleanup();
  }
});

test("fallback: diff unavailable outside git", async () => {
  const h = setup();
  try {
    fs.rmSync(path.join(h.repo, ".git"), { recursive: true, force: true });
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    await expectFallback(h, /diff unavailable/);
  } finally {
    h.cleanup();
  }
});

async function runNoFull(h: H, core = true) {
  if (core) {
    const cfg = path.join(h.repo, "holdout.config.yml");
    fs.writeFileSync(cfg, fs.readFileSync(cfg, "utf8").replace("  shared:\n", '  shared:\n    scenarios: ["game-over"]\n'));
    h.git("commit", "-qam", "core scenarios");
  }
  return (edit: string) => {
    fs.writeFileSync(path.join(h.repo, edit), "// edit\n");
    return runIosHoldout({ ...h.options, changedOnly: true, noFull: true });
  };
}

test("--no-full: a mapped change runs only its own bucket", async () => {
  const h = setup();
  try {
    const r = await (await runNoFull(h))("MyApp/MyAppSound.swift");
    assert.deepEqual(onlyTesting(h.testArgs[0]), ["-only-testing:HoldoutUITests/HoldoutUITests/testSoundToggle"]);
    assert.doesNotMatch(r.cliText, /Full run needed/);
  } finally {
    h.cleanup();
  }
});

test("--no-full: a shared or unmapped change runs mapped and core scenarios, and says a full run is needed", async () => {
  for (const [edit, reason] of [["MyApp/MyAppEngine.swift", /shared or protected change/], ["New.swift", /unmapped change/]] as const) {
    const h = setup();
    try {
      const run = await runNoFull(h);
      fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
      const r = await run(edit);
      assert.deepEqual(onlyTesting(h.testArgs[0]).sort(), [
        "-only-testing:HoldoutUITests/HoldoutUITests/testGameOver",
        "-only-testing:HoldoutUITests/HoldoutUITests/testSoundToggle",
      ]);
      assert.deepEqual(r.report.selection?.buckets, ["audio-haptics", "shared"]);
      assert.match(r.report.selection?.fullRunNeeded ?? "", reason);
      assert.match(r.cliText, /Full run needed: /);
      assert.match(r.prCommentMd, /\*\*Full run needed:\*\* /);
    } finally {
      h.cleanup();
    }
  }
});

test("--no-full: fails instead of passing when nothing can be selected", async () => {
  const noCore = setup();
  const noMap = setup({ featureMap: false });
  try {
    await assert.rejects((await runNoFull(noCore, false))("MyApp/MyAppEngine.swift"), /Nothing was tested/);
    await assert.rejects((await runNoFull(noMap, false))("MyApp/MyAppSound.swift"), /no feature map. Nothing was tested/);
    assert.equal(noCore.testArgs.length + noMap.testArgs.length, 0);
  } finally {
    noCore.cleanup();
    noMap.cleanup();
  }
});

test("--full wins over --changed-only and runs everything", async () => {
  const h = setup();
  try {
    fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
    const r = await runIosHoldout({ ...h.options, changedOnly: true, full: true });
    assert.deepEqual(onlyTesting(h.testArgs[0]), []);
    assert.equal(r.report.selection?.mode, "fallback");
    assert.match(r.cliText, /Run mode: full/);
    const h2 = setup();
    try {
      const r2 = await runIosHoldout({ ...h2.options, full: true });
      assert.deepEqual(onlyTesting(h2.testArgs[0]), []);
      assert.equal(r2.report.selection?.mode, "full");
      assert.match(r2.cliText, /Run mode: full/);
    } finally {
      h2.cleanup();
    }
  } finally {
    h.cleanup();
  }
});

test("leakage: selective, fallback, and full reports never expose hidden source, paths, or manifest", async () => {
  const needles = [HIDDEN_SOURCE_LINE, "HiddenGameOverSecretText", HIDDEN_FILE, HIDDEN_MANIFEST_NOTE, "testSoundToggle", "testBoardSwipe", "private-holdouts", "observable_failure", "tags:"];
  const runs: Array<(h: H) => Partial<RunIosHoldoutOptions>> = [
    () => ({ changedOnly: true }),
    (h) => {
      fs.writeFileSync(path.join(h.repo, "README.md"), "x");
      return { changedOnly: true };
    },
    () => ({ full: true }),
    () => ({}),
  ];
  for (const pick of runs) {
    const h = setup();
    try {
      fs.writeFileSync(path.join(h.repo, "MyApp", "MyAppSound.swift"), "// edit\n");
      const extra = pick(h);
      const out = path.join(h.root, "report.md");
      const r = await runIosHoldout({ ...h.options, ...extra, reportOutPath: out });
      const md = fs.readFileSync(out, "utf8");
      for (const text of [r.cliText, r.prCommentMd, md]) {
        for (const n of needles) assert.equal(text.includes(n), false, `leaked ${n}`);
        assert.equal(text.includes(h.scenarios), false);
      }
    } finally {
      h.cleanup();
    }
  }
});

const GUARDED = "#if DEBUG\nenum SealedLaunch {\n  static func s() {\n    if ProcessInfo.processInfo.arguments.contains(\"--holdout-state=game-over\") {}\n  }\n}\n#endif\n";
const UNGUARDED = "enum SealedLaunch {\n  static func s() {\n    if ProcessInfo.processInfo.arguments.contains(\"--holdout-state=game-over\") {}\n  }\n}\n";

test("sealed launch: declared argument with guarded handler passes and reports the check", async () => {
  const h = setup({ sealed: true, handler: GUARDED, scenarioArgs: "--holdout-state=game-over" });
  try {
    const r = await runIosHoldout({ ...h.options, full: true });
    assert.equal(r.report.passed, true);
    assert.match(r.cliText, /PASS  sealed-launch-debug-guard/);
  } finally {
    h.cleanup();
  }
});

test("sealed launch: unguarded handler fails the run before the Simulator starts", async () => {
  const h = setup({ sealed: true, handler: UNGUARDED, scenarioArgs: "--holdout-state=game-over" });
  try {
    const r = await runIosHoldout(h.options);
    assert.equal(r.report.passed, false);
    assert.equal(h.testArgs.length, 0);
    assert.match(r.cliText, /FAIL  sealed-launch-debug-guard — sealed launch state is read outside a #if DEBUG guard/);
  } finally {
    h.cleanup();
  }
});

test("sealed launch: undeclared launch argument fails closed", async () => {
  const h = setup({ sealed: true, handler: GUARDED, scenarioArgs: "--holdout-state=unlock-all" });
  try {
    const r = await runIosHoldout(h.options);
    assert.equal(r.report.passed, false);
    assert.equal(h.testArgs.length, 0);
    assert.match(r.cliText, /FAIL  sealed-launch-arguments/);
    assert.equal(r.cliText.includes("unlock-all"), false, "argument names from hidden scenarios are not echoed");
  } finally {
    h.cleanup();
  }
});

test("sealed launch: optional Release build check scans the Release binary", async () => {
  const h = setup({ sealed: true, handler: GUARDED, scenarioArgs: "--holdout-state=game-over" });
  try {
    const ok = await runIosHoldout({ ...h.options, releaseCheck: true });
    assert.equal(ok.report.passed, true);
    assert.ok(h.builds.some((b) => b.includes("Release")));
    assert.match(ok.cliText, /PASS  sealed-launch-release-build/);

    const orig = h.deps.runCommand!;
    h.options.deps = {
      ...h.deps,
      runCommand: async (cmd, args, o) => {
        const res = await orig(cmd, args, o);
        if (args.includes("Release")) {
          const dd = args[args.indexOf("-derivedDataPath") + 1];
          fs.writeFileSync(path.join(dd, "Build", "Products", "Release-iphonesimulator", "MyApp.app", "MyApp"), Buffer.from("--holdout-state=game-over"));
        }
        return res;
      },
    };
    const bad = await runIosHoldout({ ...h.options, releaseCheck: true });
    assert.equal(bad.report.passed, false);
    assert.match(bad.cliText, /FAIL  sealed-launch-release-build/);
  } finally {
    h.cleanup();
  }
});
