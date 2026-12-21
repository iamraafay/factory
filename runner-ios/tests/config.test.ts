import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadIosHoldoutConfig, loadScenarioManifest } from "../src/config.js";

test("loadIosHoldoutConfig parses valid iOS config and accessibility contract", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ios-cfg-"));
  try {
    fs.writeFileSync(
      path.join(dir, "holdout.config.yml"),
      [
        "platform: ios",
        "scheme: TasksApp",
        "project: TasksApp.xcodeproj",
        "bundleId: com.factory.TasksApp",
        "simulatorDevice: iPhone 16",
        "iosVersion: latest",
        "accessibilityContract:",
        "  task-title-input: Text field for task title",
        "  add-task-button: Submit task button",
      ].join("\n"),
    );
    const cfg = loadIosHoldoutConfig(dir);
    assert.equal(cfg.scheme, "TasksApp");
    assert.equal(cfg.project, "TasksApp.xcodeproj");
    assert.equal(cfg.bundleId, "com.factory.TasksApp");
    assert.equal(cfg.simulatorDevice, "iPhone 16");
    assert.equal(cfg.accessibilityContract?.["task-title-input"], "Text field for task title");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("loadIosHoldoutConfig rejects missing required fields", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ios-cfg-bad-"));
  try {
    fs.writeFileSync(path.join(dir, "holdout.config.yml"), "scheme: TasksApp\n");
    assert.throws(() => loadIosHoldoutConfig(dir), /bundleId/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("loadScenarioManifest reads scenario mappings and falls back safely", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ios-manifest-"));
  try {
    const fallback = loadScenarioManifest(dir);
    assert.equal(fallback.scheme, "HoldoutUITests");
    assert.deepEqual(fallback.scenarios, {});

    fs.writeFileSync(
      path.join(dir, "manifest.yml"),
      [
        "project: HoldoutUITests.xcodeproj",
        "scheme: HoldoutUITests",
        "scenarios:",
        "  testAddTask:",
        "    name: add-task",
        "    observable_failure: task did not appear",
      ].join("\n"),
    );
    const loaded = loadScenarioManifest(dir);
    assert.equal(loaded.scenarios.testAddTask.name, "add-task");
    assert.equal(loaded.scenarios.testAddTask.observable_failure, "task did not appear");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
