import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import type { IosHoldoutConfig, IosScenarioManifest } from "./types.js";

export function loadIosHoldoutConfig(targetDir: string): IosHoldoutConfig {
  const candidates = [
    path.join(targetDir, "holdout.config.yml"),
    path.join(targetDir, "holdout.config.yaml"),
  ];
  const file = candidates.find((candidate) => fs.existsSync(candidate));
  if (!file) {
    throw new Error(`Missing holdout.config.yml in ${targetDir}`);
  }
  return loadIosHoldoutConfigFile(file);
}

export function loadIosHoldoutConfigFile(file: string): IosHoldoutConfig {
  if (!fs.existsSync(file)) {
    throw new Error(`Config file not found: ${file}`);
  }
  const raw = parse(fs.readFileSync(file, "utf8")) as Partial<IosHoldoutConfig> | null;
  if (!raw || typeof raw !== "object") {
    throw new Error("holdout.config.yml must be a YAML mapping");
  }
  if (!raw.scheme || typeof raw.scheme !== "string") {
    throw new Error("holdout.config.yml requires a string 'scheme'");
  }
  if (!raw.bundleId || typeof raw.bundleId !== "string") {
    throw new Error("holdout.config.yml requires a string 'bundleId'");
  }
  if (!raw.project && !raw.workspace) {
    throw new Error("holdout.config.yml requires either 'project' or 'workspace'");
  }
  const simulatorDevice =
    typeof raw.simulatorDevice === "string" && raw.simulatorDevice.trim()
      ? raw.simulatorDevice.trim()
      : "iPhone 16";

  const accessibilityContract: Record<string, string> | undefined =
    raw.accessibilityContract && typeof raw.accessibilityContract === "object"
      ? Object.fromEntries(
          Object.entries(raw.accessibilityContract)
            .filter(([k, v]) => typeof k === "string" && typeof v === "string")
            .map(([k, v]) => [k, String(v)]),
        )
      : undefined;

  return {
    platform: "ios",
    scheme: raw.scheme.trim(),
    project: typeof raw.project === "string" ? raw.project.trim() : undefined,
    workspace: typeof raw.workspace === "string" ? raw.workspace.trim() : undefined,
    bundleId: raw.bundleId.trim(),
    simulatorDevice,
    iosVersion: typeof raw.iosVersion === "string" ? raw.iosVersion.trim() : undefined,
    accessibilityContract,
  };
}

export function loadScenarioManifest(bundleDir: string): IosScenarioManifest {
  const candidates = [
    path.join(bundleDir, "manifest.yml"),
    path.join(bundleDir, "manifest.yaml"),
  ];
  const file = candidates.find((candidate) => fs.existsSync(candidate));
  if (!file) {
    return {
      project: "HoldoutUITests.xcodeproj",
      scheme: "HoldoutUITests",
      testTarget: "HoldoutUITests",
      scenarios: {},
    };
  }
  const raw = parse(fs.readFileSync(file, "utf8")) as Partial<IosScenarioManifest> | null;
  if (!raw || typeof raw !== "object") {
    throw new Error("Scenario manifest.yml must be a YAML mapping");
  }
  const scheme = typeof raw.scheme === "string" && raw.scheme.trim() ? raw.scheme.trim() : "HoldoutUITests";
  const scenarios: IosScenarioManifest["scenarios"] = {};
  if (raw.scenarios && typeof raw.scenarios === "object") {
    for (const [key, value] of Object.entries(raw.scenarios)) {
      if (value && typeof value === "object") {
        const entry = value as { name?: unknown; observable_failure?: unknown };
        scenarios[key] = {
          name: typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : key,
          observable_failure:
            typeof entry.observable_failure === "string" && entry.observable_failure.trim()
              ? entry.observable_failure.trim()
              : "scenario failed an observable check",
        };
      }
    }
  }
  return {
    project: typeof raw.project === "string" && raw.project.trim() ? raw.project.trim() : undefined,
    scheme,
    testTarget: typeof raw.testTarget === "string" && raw.testTarget.trim() ? raw.testTarget.trim() : scheme,
    scenarios,
  };
}
