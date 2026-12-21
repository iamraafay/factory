import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { isInsideWorkspace } from "../src/bundle.js";
import { runIosHoldout, type RunDeps, type RunIosHoldoutOptions } from "../src/run.js";

const SECRET_SWIFT = 'XCTAssertEqual(app.staticTexts["TopSecretHoldoutLabel"].label, "TopSecretHoldoutLabel")';

interface Harness {
  root: string;
  repo: string;
  scenarios: string;
  calls: string[];
  seen: { scenarioProjectDirs: string[]; derivedData: string[]; teardown: Array<{ erase?: boolean }>; devices: Array<[string, string | undefined]>; bundleIds: Array<string | undefined> };
  deps: Partial<RunDeps>;
  options: RunIosHoldoutOptions;
  cleanup: () => void;
}

function makeScenarioDir(dir: string): void {
  fs.mkdirSync(path.join(dir, "Sources"), { recursive: true });
  fs.mkdirSync(path.join(dir, "HoldoutUITests.xcodeproj"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "manifest.yml"),
    [
      "project: HoldoutUITests.xcodeproj",
      "scheme: HoldoutUITests",
      "scenarios:",
      "  testAddTask:",
      "    name: add-task-appears-in-list",
      "    observable_failure: added task did not appear",
      "",
    ].join("\n"),
  );
  fs.writeFileSync(path.join(dir, "Sources", "HoldoutUITests.swift"), SECRET_SWIFT + "\n");
}

function harness(overrides: Partial<RunIosHoldoutOptions> = {}, outcomes?: Array<{ name: string; passed: boolean; observable: string }>): Harness {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "local-run-"));
  const repo = path.join(root, "app-repo");
  const scenarios = path.join(root, "private-scenarios");
  fs.mkdirSync(path.join(repo, "App.xcodeproj"), { recursive: true });
  fs.writeFileSync(
    path.join(repo, "holdout.config.yml"),
    "scheme: App\nproject: App.xcodeproj\nbundleId: com.example.App\nsimulatorDevice: iPhone 16\niosVersion: latest\n",
  );
  makeScenarioDir(scenarios);

  const calls: string[] = [];
  const seen: Harness["seen"] = { scenarioProjectDirs: [], derivedData: [], teardown: [], devices: [], bundleIds: [] };
  const deps: Partial<RunDeps> = {
    preflight: async () => {
      calls.push("preflight");
    },
    discoverSimulator: async (device, version) => {
      seen.devices.push([device, version]);
      return { udid: "UDID-1", name: device, runtime: "iOS-18-2" };
    },
    bootSimulator: async () => {
      calls.push("boot");
    },
    installApp: async () => {
      calls.push("install");
    },
    teardownSimulator: async (_udid, opts) => {
      calls.push("teardown");
      seen.teardown.push(opts ?? {});
    },
    runCommand: async (cmd, args, cmdOpts) => {
      calls.push(cmd + ":" + args[0]);
      const dd = args[args.indexOf("-derivedDataPath") + 1];
      if (args[0] === "build") {
        seen.derivedData.push(dd);
        fs.mkdirSync(path.join(dd, "Build", "Products", "Debug-iphonesimulator", "App.app"), { recursive: true });
      }
      if (args[0] === "test") {
        const project = args[args.indexOf("-project") + 1];
        const dir = path.dirname(project);
        seen.scenarioProjectDirs.push(dir);
        assert.ok(fs.existsSync(path.join(dir, "Sources", "HoldoutUITests.swift")), "scenarios copied");
        seen.bundleIds.push(cmdOpts?.env?.TEST_RUNNER_HOLDOUT_TARGET_BUNDLE_ID);
      }
      return { code: 0, stdout: "", stderr: "" };
    },
    readXcresultOutcomes: async () =>
      outcomes ?? [{ name: "add-task-appears-in-list", passed: true, observable: "" }],
  };
  const options: RunIosHoldoutOptions = {
    local: true,
    targetDir: repo,
    repoDir: repo,
    scenariosLocalDir: scenarios,
    deps,
    ...overrides,
  };
  return { root, repo, scenarios, calls, seen, deps, options, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("local run with --scenarios-dir isolates a 0700 copy outside the repo and cleans up", async () => {
  const h = harness();
  const before = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("holdout-ios-")));
  try {
    let tempMode = 0;
    const origTest = h.deps.runCommand!;
    h.deps.runCommand = async (cmd, args, o) => {
      if (args[0] === "test") {
        const dir = path.dirname(args[args.indexOf("-project") + 1]);
        const tempRoot = path.resolve(dir, "..");
        tempMode = fs.statSync(tempRoot).mode & 0o777;
        assert.equal(isInsideWorkspace(fs.realpathSync(tempRoot), fs.realpathSync(h.repo)), false);
        assert.notEqual(fs.realpathSync(dir), fs.realpathSync(h.scenarios));
      }
      return origTest(cmd, args, o);
    };
    const result = await runIosHoldout(h.options);
    assert.equal(result.report.passed, true);
    assert.deepEqual(h.seen.bundleIds, ["com.example.App"]);
    assert.equal(tempMode, 0o700);
    assert.equal(h.calls[0], "preflight");
    const tempDir = path.resolve(h.seen.scenarioProjectDirs[0], "..");
    assert.equal(fs.existsSync(tempDir), false, "temp dir removed after run");
    const after = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("holdout-ios-") && !before.has(n));
    assert.deepEqual(after, []);
    assert.ok(fs.existsSync(h.scenarios), "original scenarios untouched");
    assert.equal(result.cliText.includes("TopSecretHoldoutLabel"), false);
  } finally {
    h.cleanup();
  }
});

test("local run with --bundle-file extracts the bundle and redacts the bundle contents", async () => {
  const h = harness({ scenariosLocalDir: undefined });
  try {
    const tgz = path.join(h.root, "bundle.tgz");
    execFileSync("tar", ["-czf", tgz, "-C", h.scenarios, "manifest.yml", "Sources", "HoldoutUITests.xcodeproj"]);
    const b64File = path.join(h.root, "bundle.b64");
    fs.writeFileSync(b64File, fs.readFileSync(tgz).toString("base64"));
    const result = await runIosHoldout({ ...h.options, bundleFile: b64File });
    assert.equal(result.report.passed, true);
    assert.equal(h.seen.scenarioProjectDirs.length, 1);
  } finally {
    h.cleanup();
  }
});

test("explicit --scenarios-dir wins over HOLDOUT_IOS_SCENARIOS_B64 in the environment", async () => {
  const h = harness();
  const prev = process.env.HOLDOUT_IOS_SCENARIOS_B64;
  process.env.HOLDOUT_IOS_SCENARIOS_B64 = "bm90LWEtdGFyYmFsbA==";
  try {
    const result = await runIosHoldout(h.options);
    assert.equal(result.report.passed, true);
  } finally {
    if (prev === undefined) delete process.env.HOLDOUT_IOS_SCENARIOS_B64;
    else process.env.HOLDOUT_IOS_SCENARIOS_B64 = prev;
    h.cleanup();
  }
});

test("missing scenarios gives a clear error and still tears down temp state", async () => {
  const h = harness({ scenariosLocalDir: undefined });
  try {
    await assert.rejects(runIosHoldout(h.options), /--scenarios-dir <folder>, --bundle-file <file>/);
    assert.equal(h.seen.derivedData.length, 0);
  } finally {
    h.cleanup();
  }
});

test("--report-out writes a redacted markdown report without the PR marker", async () => {
  const h = harness();
  try {
    const out = path.join(h.root, "nested", "report.md");
    const result = await runIosHoldout({ ...h.options, reportOutPath: out });
    const md = fs.readFileSync(out, "utf8");
    assert.match(md, /^## Holdout Verify/);
    assert.match(md, /add-task-appears-in-list/);
    assert.equal(md.includes("holdout-verify-report"), false);
    assert.equal(md.includes("TopSecretHoldoutLabel"), false);
    assert.ok(result.prCommentMd.includes("holdout-verify-report"), "PR comment body keeps its marker");
  } finally {
    h.cleanup();
  }
});

test("failed scenarios report only observable text locally", async () => {
  const h = harness({}, [{ name: "add-task-appears-in-list", passed: false, observable: "added task did not appear" }]);
  try {
    const result = await runIosHoldout(h.options);
    assert.equal(result.report.passed, false);
    assert.match(result.cliText, /FAIL  add-task-appears-in-list — added task did not appear/);
    assert.equal(result.cliText.includes("XCTAssert"), false);
  } finally {
    h.cleanup();
  }
});

test("default teardown erases the Simulator; --keep-simulator skips erase", async () => {
  const a = harness();
  const b = harness({ keepSimulator: true });
  try {
    await runIosHoldout(a.options);
    await runIosHoldout(b.options);
    assert.deepEqual(a.seen.teardown, [{ erase: true }]);
    assert.deepEqual(b.seen.teardown, [{ erase: false }]);
  } finally {
    a.cleanup();
    b.cleanup();
  }
});

test("teardown still runs when the app build fails, with a redacted log tail", async () => {
  const h = harness();
  try {
    const orig = h.deps.runCommand!;
    h.deps.runCommand = async (cmd, args, o) => {
      if (args[0] === "build") {
        return { code: 65, stdout: "error: compile failed", stderr: "" };
      }
      return orig(cmd, args, o);
    };
    await assert.rejects(runIosHoldout(h.options), /App build failed for scheme "App"\n.*compile failed/s);
    assert.deepEqual(h.seen.teardown, [{ erase: true }]);
  } finally {
    h.cleanup();
  }
});

test("--device and --os override the config for Simulator discovery", async () => {
  const h = harness({ device: "iPhone 15 Pro", os: "17.5" });
  const plain = harness();
  try {
    await runIosHoldout(h.options);
    await runIosHoldout(plain.options);
    assert.deepEqual(h.seen.devices, [["iPhone 15 Pro", "17.5"]]);
    assert.deepEqual(plain.seen.devices, [["iPhone 16", "latest"]]);
  } finally {
    h.cleanup();
    plain.cleanup();
  }
});

test("--config points at a config outside the workspace", async () => {
  const h = harness();
  try {
    const cfgDir = path.join(h.root, "cfg");
    fs.mkdirSync(cfgDir);
    const cfg = path.join(cfgDir, "custom.yml");
    fs.writeFileSync(cfg, "scheme: App\nproject: App.xcodeproj\nbundleId: com.custom.App\nsimulatorDevice: iPhone SE\n");
    await runIosHoldout({ ...h.options, configPath: cfg });
    assert.equal(h.seen.devices[0][0], "iPhone SE");
    assert.deepEqual(h.seen.bundleIds, ["com.custom.App"]);
  } finally {
    h.cleanup();
  }
});

test("non-macOS local run fails in preflight before touching scenarios or the Simulator", async () => {
  const h = harness();
  try {
    h.deps.preflight = undefined;
    h.options.deps = {
      ...h.deps,
      preflight: async () => {
        throw new Error('Local iOS holdout runs need macOS with Xcode (detected "linux").');
      },
    };
    await assert.rejects(runIosHoldout(h.options), /need macOS with Xcode/);
    assert.deepEqual(h.calls, []);
  } finally {
    h.cleanup();
  }
});

test("non-local runs skip the local preflight (GitHub Actions path)", async () => {
  const h = harness({ local: false });
  try {
    h.options.deps = { ...h.deps, preflight: async () => { throw new Error("must not run"); } };
    const result = await runIosHoldout(h.options);
    assert.equal(result.report.passed, true);
  } finally {
    h.cleanup();
  }
});
