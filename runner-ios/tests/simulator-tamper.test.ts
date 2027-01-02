import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { selectSimulatorDevice } from "../src/simulator.js";
import { detectConfigTamper, isProtectedIosPath } from "../src/tamper.js";

test("selectSimulatorDevice picks exact device on newest matching iOS runtime", () => {
  const payload = {
    devices: {
      "com.apple.CoreSimulator.SimRuntime.iOS-17-5": [
        { udid: "old-16", name: "iPhone 16", state: "Shutdown", isAvailable: true },
      ],
      "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [
        { udid: "new-16", name: "iPhone 16", state: "Shutdown", isAvailable: true },
        { udid: "new-se", name: "iPhone SE", state: "Shutdown", isAvailable: true },
      ],
    },
  };
  const chosen = selectSimulatorDevice(payload, "iPhone 16", "latest");
  assert.equal(chosen.udid, "new-16");
  assert.equal(selectSimulatorDevice(payload, "iPhone 16", "17.5").udid, "old-16");
  assert.equal(selectSimulatorDevice(payload, "OLD-16").udid, "old-16", "an ID works too");
});

test("selectSimulatorDevice stops instead of using another Simulator", () => {
  const device = (udid: string, name: string, isAvailable = true) => ({ udid, name, state: "Shutdown", isAvailable });
  const payload = {
    devices: {
      "com.apple.CoreSimulator.SimRuntime.iOS-18-20": [
        device("a", "iPhone 16"),
        device("b", "QA iPhone"),
        device("c", "QA iPhone"),
        device("d", "iPhone SE", false),
      ],
    },
  };
  assert.throws(() => selectSimulatorDevice(payload, "iPhone 99"), /No available iOS Simulator "iPhone 99"\. Stopped/);
  assert.throws(() => selectSimulatorDevice(payload, "iPhone SE"), /No available iOS Simulator/);
  assert.throws(() => selectSimulatorDevice(payload, "iPhone 16", "18.2"), /"iPhone 16" with iOS 18\.2/);
  assert.throws(() => selectSimulatorDevice(payload, "QA iPhone"), /2 Simulators are named "QA iPhone"/);
  assert.throws(() => selectSimulatorDevice(payload, ""), /No Simulator chosen/);
  assert.throws(() => selectSimulatorDevice({ devices: {} }, "iPhone 16"), /No available iOS Simulator/);
});

test("isProtectedIosPath identifies holdout config and iOS workflow", () => {
  assert.equal(isProtectedIosPath("examples/ios-tasks-app/holdout.config.yml"), true);
  assert.equal(isProtectedIosPath(".github/workflows/holdout-verify-ios.yml"), true);
  assert.equal(isProtectedIosPath("examples/ios-tasks-app/Sources/ContentView.swift"), false);
});

test("detectConfigTamper flags edits to existing holdout.config.yml unless approved", async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "ios-tamper-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: repo,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.com",
      },
    });
  try {
    git("init", "-b", "main");
    fs.writeFileSync(path.join(repo, "holdout.config.yml"), "scheme: TasksApp\n");
    git("add", ".");
    git("commit", "-m", "initial");

    git("checkout", "-b", "feature");
    fs.writeFileSync(path.join(repo, "holdout.config.yml"), "scheme: StubApp\n");
    git("add", ".");
    git("commit", "-m", "modify config");

    const unapproved = await detectConfigTamper({ repoDir: repo, baseRef: "main", approved: false });
    assert.equal(unapproved.flagged, true);
    assert.equal(unapproved.approved, false);

    const approved = await detectConfigTamper({ repoDir: repo, baseRef: "main", approved: true });
    assert.equal(approved.flagged, true);
    assert.equal(approved.approved, true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
