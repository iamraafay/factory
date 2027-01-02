import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import type {
  FeatureMap,
  FeatureMapEntry,
  IosHoldoutConfig,
  IosScenarioManifest,
  ReleaseSafetyConfig,
  SealedLaunchState,
} from "./types.js";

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
  const raw = parse(fs.readFileSync(file, "utf8")) as (Partial<IosHoldoutConfig> & Record<string, unknown>) | null;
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
  // Left empty if it's missing. The run then stops, unless --device names a Simulator.
  const simulatorDevice = typeof raw.simulatorDevice === "string" ? raw.simulatorDevice.trim() : "";

  const accessibilityContract: Record<string, string> | undefined =
    raw.accessibilityContract && typeof raw.accessibilityContract === "object"
      ? Object.fromEntries(
          Object.entries(raw.accessibilityContract)
            .filter(([k, v]) => typeof k === "string" && typeof v === "string")
            .map(([k, v]) => [k, String(v)]),
        )
      : undefined;

  const featureMap = raw.featureMap === undefined || raw.featureMap === null ? undefined : parseFeatureMap(raw.featureMap);
  const sealedLaunchStates =
    raw.sealedLaunchStates === undefined || raw.sealedLaunchStates === null
      ? undefined
      : parseSealedLaunchStates(raw.sealedLaunchStates);
  const releaseSafety =
    raw.releaseSafety === undefined || raw.releaseSafety === null ? undefined : parseReleaseSafety(raw.releaseSafety);

  return {
    platform: "ios",
    scheme: raw.scheme.trim(),
    project: typeof raw.project === "string" ? raw.project.trim() : undefined,
    workspace: typeof raw.workspace === "string" ? raw.workspace.trim() : undefined,
    bundleId: raw.bundleId.trim(),
    simulatorDevice,
    iosVersion: typeof raw.iosVersion === "string" ? raw.iosVersion.trim() : undefined,
    accessibilityContract,
    ...(featureMap ? { featureMap } : {}),
    ...(sealedLaunchStates ? { sealedLaunchStates } : {}),
    ...(releaseSafety ? { releaseSafety } : {}),
  };
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringList(value: unknown, where: string): string[] {
  if (value === undefined || value === null) return [];
  const list = typeof value === "string" ? [value] : value;
  if (!Array.isArray(list) || !list.every((item) => typeof item === "string" && item.trim())) {
    throw new Error(`holdout.config.yml: ${where} must be a list of non-empty strings`);
  }
  return (list as string[]).map((item) => item.trim());
}

const FEATURE_ENTRY_KEYS = new Set(["paths", "scenarios", "tags", "prefixes"]);
const SHARED_KEYS = FEATURE_ENTRY_KEYS;
const FEATURE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * featureMap:
 *   shared:
 *     paths: [...]
 *     scenarios | tags | prefixes: [...]   (optional core scenarios for --no-full)
 *   <feature>:
 *     paths: [...]
 *     scenarios | tags | prefixes: [...]
 */
export function parseFeatureMap(value: unknown): FeatureMap {
  if (!isMapping(value)) {
    throw new Error("holdout.config.yml: 'featureMap' must be a mapping of feature names");
  }
  const shared: string[] = [];
  let sharedScenarios: string[] = [];
  const features: Record<string, FeatureMapEntry> = {};
  for (const [name, entry] of Object.entries(value)) {
    if (!FEATURE_NAME.test(name)) {
      throw new Error(`holdout.config.yml: featureMap name "${name}" must use letters, digits, '.', '_' or '-'`);
    }
    if (name === "shared") {
      if (Array.isArray(entry) || typeof entry === "string") {
        shared.push(...stringList(entry, "featureMap.shared"));
        continue;
      }
      if (!isMapping(entry)) {
        throw new Error("holdout.config.yml: 'featureMap.shared' must be a mapping with 'paths'");
      }
      for (const key of Object.keys(entry)) {
        if (!SHARED_KEYS.has(key)) {
          throw new Error(`holdout.config.yml: unknown key "${key}" in featureMap.shared`);
        }
      }
      shared.push(...stringList(entry.paths, "featureMap.shared.paths"));
      sharedScenarios = scenarioLabels(entry, "shared");
      continue;
    }
    if (!isMapping(entry)) {
      throw new Error(`holdout.config.yml: featureMap.${name} must be a mapping with 'paths' and scenario tags`);
    }
    for (const key of Object.keys(entry)) {
      if (!FEATURE_ENTRY_KEYS.has(key)) {
        throw new Error(`holdout.config.yml: unknown key "${key}" in featureMap.${name}`);
      }
    }
    features[name] = {
      paths: stringList(entry.paths, `featureMap.${name}.paths`),
      scenarios: scenarioLabels(entry, name),
    };
  }
  return { shared: [...new Set(shared)], ...(sharedScenarios.length > 0 ? { sharedScenarios } : {}), features };
}

function scenarioLabels(entry: Record<string, unknown>, name: string): string[] {
  return [
    ...new Set([
      ...stringList(entry.scenarios, `featureMap.${name}.scenarios`),
      ...stringList(entry.tags, `featureMap.${name}.tags`),
      ...stringList(entry.prefixes, `featureMap.${name}.prefixes`),
    ]),
  ];
}

const SEALED_STATE_KEYS = new Set(["argument", "description"]);

/** A sealed launch argument: a flag, optionally with =value. */
export const SEALED_ARGUMENT_PATTERN = /^--[A-Za-z0-9][A-Za-z0-9._-]*(?:=[^\s"']+)?$/;

export function parseSealedLaunchStates(value: unknown): Record<string, SealedLaunchState> {
  if (!isMapping(value)) {
    throw new Error("holdout.config.yml: 'sealedLaunchStates' must be a mapping of state names");
  }
  const states: Record<string, SealedLaunchState> = {};
  const seen = new Set<string>();
  for (const [name, entry] of Object.entries(value)) {
    if (!FEATURE_NAME.test(name)) {
      throw new Error(`holdout.config.yml: sealedLaunchStates name "${name}" must use letters, digits, '.', '_' or '-'`);
    }
    let argument: unknown;
    let description: unknown;
    if (typeof entry === "string") {
      argument = entry;
    } else if (isMapping(entry)) {
      for (const key of Object.keys(entry)) {
        if (!SEALED_STATE_KEYS.has(key)) {
          throw new Error(`holdout.config.yml: unknown key "${key}" in sealedLaunchStates.${name}`);
        }
      }
      argument = entry.argument;
      description = entry.description;
    } else {
      throw new Error(`holdout.config.yml: sealedLaunchStates.${name} must declare an 'argument'`);
    }
    if (typeof argument !== "string" || !SEALED_ARGUMENT_PATTERN.test(argument.trim())) {
      throw new Error(
        `holdout.config.yml: sealedLaunchStates.${name}.argument must be a launch argument like "--holdout-state=${name}"`,
      );
    }
    const trimmed = argument.trim();
    if (seen.has(trimmed)) {
      throw new Error(`holdout.config.yml: sealedLaunchStates argument "${trimmed}" is declared twice`);
    }
    seen.add(trimmed);
    states[name] = {
      argument: trimmed,
      ...(typeof description === "string" && description.trim() ? { description: description.trim() } : {}),
    };
  }
  return states;
}

function parseReleaseSafety(value: unknown): ReleaseSafetyConfig {
  if (!isMapping(value)) {
    throw new Error("holdout.config.yml: 'releaseSafety' must be a mapping");
  }
  for (const key of Object.keys(value)) {
    if (key !== "releaseBuildCheck") {
      throw new Error(`holdout.config.yml: unknown key "${key}" in releaseSafety`);
    }
  }
  if (value.releaseBuildCheck !== undefined && typeof value.releaseBuildCheck !== "boolean") {
    throw new Error("holdout.config.yml: releaseSafety.releaseBuildCheck must be true or false");
  }
  return { releaseBuildCheck: value.releaseBuildCheck === true };
}

function parseTags(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const list = typeof value === "string" ? [value] : value;
  if (!Array.isArray(list)) return undefined;
  const tags = list.filter((t): t is string => typeof t === "string" && t.trim().length > 0).map((t) => t.trim());
  return tags.length > 0 ? [...new Set(tags)] : undefined;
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
  const raw = parse(fs.readFileSync(file, "utf8")) as (Partial<IosScenarioManifest> & { tags?: unknown }) | null;
  if (!raw || typeof raw !== "object") {
    throw new Error("Scenario manifest.yml must be a YAML mapping");
  }
  const scheme = typeof raw.scheme === "string" && raw.scheme.trim() ? raw.scheme.trim() : "HoldoutUITests";
  const scenarios: IosScenarioManifest["scenarios"] = {};
  if (raw.scenarios && typeof raw.scenarios === "object") {
    for (const [key, value] of Object.entries(raw.scenarios)) {
      if (value && typeof value === "object") {
        const entry = value as { name?: unknown; observable_failure?: unknown; tags?: unknown; class?: unknown };
        const tags = parseTags(entry.tags);
        scenarios[key] = {
          name: typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : key,
          observable_failure:
            typeof entry.observable_failure === "string" && entry.observable_failure.trim()
              ? entry.observable_failure.trim()
              : "scenario failed an observable check",
          ...(tags ? { tags } : {}),
          ...(typeof entry.class === "string" && entry.class.trim() ? { class: entry.class.trim() } : {}),
        };
      } else if (typeof (value as unknown) === "string" && (value as string).trim()) {
        scenarios[key] = { name: (value as string).trim(), observable_failure: "scenario failed an observable check" };
      }
    }
  }
  // Optional top-level "tags:" mapping of scenario key -> tag list.
  if (isMapping(raw.tags)) {
    for (const [key, value] of Object.entries(raw.tags)) {
      const tags = parseTags(value);
      if (tags && scenarios[key]) {
        scenarios[key] = { ...scenarios[key], tags: [...new Set([...(scenarios[key].tags ?? []), ...tags])] };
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
