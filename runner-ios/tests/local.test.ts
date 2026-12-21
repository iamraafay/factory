import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseArgs, resolveRunOptions } from "../src/cli-args.js";
import {
  decideComment,
  expandHome,
  isLocalMode,
  preflightLocalMacOS,
  readBundleFile,
  resolveScenarioSource,
} from "../src/local.js";

const ok = async () => ({ code: 0, stdout: "", stderr: "" });
const missing = async () => ({ code: 1, stdout: "", stderr: "not found" });

test("isLocalMode auto-detects outside GitHub Actions and honours --local", () => {
  assert.equal(isLocalMode({}), true);
  assert.equal(isLocalMode({ GITHUB_ACTIONS: "false" }), true);
  assert.equal(isLocalMode({ GITHUB_ACTIONS: "true" }), false);
  assert.equal(isLocalMode({ GITHUB_ACTIONS: "true" }, true), true);
});

test("preflight rejects non-macOS with an actionable message", async () => {
  await assert.rejects(
    preflightLocalMacOS({ platform: "linux", exec: ok }),
    /need macOS with Xcode \(detected "linux"\)/,
  );
});

test("preflight reports missing xcodebuild and missing simctl separately", async () => {
  await assert.rejects(
    preflightLocalMacOS({ platform: "darwin", exec: missing }),
    /xcodebuild was not found.*xcode-select --install/,
  );
  const onlyXcodebuild = async (cmd: string) => (cmd === "xcodebuild" ? ok() : missing());
  await assert.rejects(
    preflightLocalMacOS({ platform: "darwin", exec: onlyXcodebuild }),
    /xcrun simctl is unavailable/,
  );
});

test("preflight passes on macOS with Xcode tools", async () => {
  const calls: string[] = [];
  await preflightLocalMacOS({
    platform: "darwin",
    exec: async (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      return ok();
    },
  });
  assert.deepEqual(calls, ["xcodebuild -version", "xcrun --find simctl"]);
});

test("parseArgs handles booleans, values, and --key=value", () => {
  const { command, flags } = parseArgs([
    "run",
    "--local",
    "--no-comment",
    "--keep-simulator",
    "--device",
    "iPhone 16",
    "--os=18.2",
    "--scenarios-dir",
    "~/s",
  ]);
  assert.equal(command, "run");
  assert.equal(flags["local"], "true");
  assert.equal(flags["no-comment"], "true");
  assert.equal(flags["keep-simulator"], "true");
  assert.equal(flags["device"], "iPhone 16");
  assert.equal(flags["os"], "18.2");
  assert.equal(flags["scenarios-dir"], "~/s");
});

test("parseArgs keeps the value after a boolean flag", () => {
  const { flags } = parseArgs(["run", "--check-tamper", "--base", "origin/main"]);
  assert.equal(flags["check-tamper"], "true");
  assert.equal(flags["base"], "origin/main");
});

test("resolveRunOptions: defaults to local mode with cwd as workspace and config dir as target", () => {
  const r = resolveRunOptions({}, { HOME: "/home/me" }, "/work/app");
  assert.equal(r.local, true);
  assert.equal(r.options.local, true);
  assert.equal(r.options.repoDir, "/work/app");
  assert.equal(r.options.targetDir, "/work/app");
  assert.equal(r.options.checkTamper, false);
  assert.equal(r.options.keepSimulator, false);
});

test("resolveRunOptions: maps local flags, expands ~, and prefers INIT_CWD in local mode", () => {
  const r = resolveRunOptions(
    {
      config: "cfg/holdout.config.yml",
      workspace: "/repo",
      "scenarios-dir": "~/holdout-scenarios/ios",
      "report-out": "out/report.md",
      device: "iPhone 15",
      os: "17.5",
      "keep-simulator": "true",
      "no-comment": "true",
    },
    { HOME: "/home/me", INIT_CWD: "/launch" },
    "/somewhere/else",
  );
  assert.equal(r.options.configPath, "/launch/cfg/holdout.config.yml");
  assert.equal(r.options.targetDir, "/launch/cfg");
  assert.equal(r.options.repoDir, "/repo");
  assert.equal(r.options.scenariosLocalDir, "/home/me/holdout-scenarios/ios");
  assert.equal(r.options.reportOutPath, "/launch/out/report.md");
  assert.equal(r.options.device, "iPhone 15");
  assert.equal(r.options.os, "17.5");
  assert.equal(r.options.keepSimulator, true);
  assert.equal(r.noComment, true);
});

test("resolveRunOptions: GitHub Actions invocation keeps legacy behaviour", () => {
  const r = resolveRunOptions(
    {
      target: "examples/ios-tasks-app",
      repo: "/github/workspace",
      "report-md": "/tmp/r.md",
      "check-tamper": "true",
      base: "origin/main",
      scenarios: "examples/holdout-demo-scenarios/ios",
    },
    { GITHUB_ACTIONS: "true", INIT_CWD: "/ignored" },
    "/github/workspace",
  );
  assert.equal(r.local, false);
  assert.equal(r.options.targetDir, "/github/workspace/examples/ios-tasks-app");
  assert.equal(r.options.repoDir, "/github/workspace");
  assert.equal(r.options.checkTamper, true);
  assert.equal(r.options.baseRef, "origin/main");
  assert.equal(r.options.reportMdPath, "/tmp/r.md");
  assert.equal(r.options.scenariosDir, "/github/workspace/examples/holdout-demo-scenarios/ios");
  assert.equal(r.options.scenariosLocalDir, undefined);
});

test("resolveRunOptions rejects conflicting scenario sources and valueless flags", () => {
  assert.throws(
    () => resolveRunOptions({ "scenarios-dir": "a", "bundle-file": "b" }, {}, "/x"),
    /Choose one scenario source/,
  );
  assert.throws(() => resolveRunOptions({ "scenarios-dir": "true" }, {}, "/x"), /requires a value/);
});

test("resolveScenarioSource precedence", () => {
  const env = { HOLDOUT_IOS_SCENARIOS_B64: "ZW52" };
  assert.deepEqual(
    resolveScenarioSource({ scenariosLocalDir: "/d", scenariosB64: "ZmxhZw==", scenariosDir: "/f" }, env),
    { kind: "local-dir", dir: "/d" },
  );
  assert.deepEqual(resolveScenarioSource({ scenariosB64: "ZmxhZw==", scenariosDir: "/f" }, env), {
    kind: "bundle",
    b64: "ZmxhZw==",
    origin: "flag",
  });
  assert.deepEqual(resolveScenarioSource({ scenariosDir: "/f" }, env), {
    kind: "bundle",
    b64: "ZW52",
    origin: "env",
  });
  assert.deepEqual(resolveScenarioSource({ scenariosDir: "/f" }, {}), { kind: "fallback-dir", dir: "/f" });
  assert.deepEqual(resolveScenarioSource({}, {}), { kind: "none" });
});

test("readBundleFile accepts base64 text and raw gzip archives", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-file-"));
  try {
    const src = path.join(dir, "src");
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(src, "manifest.yml"), "scheme: HoldoutUITests\n");
    const tgz = path.join(dir, "b.tgz");
    execFileSync("tar", ["-czf", tgz, "-C", src, "manifest.yml"]);
    const b64 = fs.readFileSync(tgz).toString("base64");

    const b64File = path.join(dir, "b.b64");
    fs.writeFileSync(b64File, b64.replace(/(.{20})/g, "$1\n") + "\n");
    assert.equal(readBundleFile(b64File), b64);
    assert.equal(readBundleFile(tgz), b64);

    assert.throws(() => readBundleFile(path.join(dir, "nope")), /Bundle file not found/);
    const empty = path.join(dir, "empty");
    fs.writeFileSync(empty, "  \n");
    assert.throws(() => readBundleFile(empty), /empty/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("decideComment never posts locally or with --no-comment", () => {
  assert.equal(decideComment({ local: true, noComment: false, hasPullRequestContext: true }).post, false);
  assert.equal(decideComment({ local: false, noComment: true, hasPullRequestContext: true }).post, false);
  assert.equal(decideComment({ local: false, noComment: false, hasPullRequestContext: false }).post, false);
  assert.equal(decideComment({ local: false, noComment: false, hasPullRequestContext: true }).post, true);
});

test("expandHome only expands a leading ~", () => {
  assert.equal(expandHome("~/a", "/h"), "/h/a");
  assert.equal(expandHome("~", "/h"), "/h");
  assert.equal(expandHome("/x/~/a", "/h"), "/x/~/a");
});
