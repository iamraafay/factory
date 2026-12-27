export interface IosHoldoutConfig {
  platform?: "ios";
  scheme: string;
  project?: string;
  workspace?: string;
  bundleId: string;
  simulatorDevice: string;
  iosVersion?: string;
  accessibilityContract?: Record<string, string>;
  /** Optional feature map used by --changed-only selective runs. */
  featureMap?: FeatureMap;
  /** Optional DEBUG-only sealed launch states the hidden scenarios may use. */
  sealedLaunchStates?: Record<string, SealedLaunchState>;
  /** Optional release-safety settings for sealed launch states. */
  releaseSafety?: ReleaseSafetyConfig;
}

export interface FeatureMapEntry {
  paths: string[];
  /** Scenario tags or name prefixes (coarse bucket labels). */
  scenarios: string[];
}

export interface FeatureMap {
  /** Globs whose change means a full run is needed. */
  shared: string[];
  /** Tags or name prefixes of the core scenarios --no-full runs when it can't tell what a change affects. */
  sharedScenarios?: string[];
  features: Record<string, FeatureMapEntry>;
}

export interface SealedLaunchState {
  argument: string;
  description?: string;
}

export interface ReleaseSafetyConfig {
  /** Build the Release configuration and scan the binary (optional, recommended before release). */
  releaseBuildCheck?: boolean;
}

export interface ScenarioManifestEntry {
  name: string;
  observable_failure: string;
  /** Coarse bucket tags used by the feature map. */
  tags?: string[];
  /** Optional XCTest class that contains this test method. */
  class?: string;
}

export interface IosScenarioManifest {
  project?: string;
  scheme: string;
  testTarget?: string;
  scenarios: Record<string, ScenarioManifestEntry>;
}

export interface ScenarioOutcome {
  name: string;
  passed: boolean;
  observable: string;
}

export interface TamperResult {
  flagged: boolean;
  approved: boolean;
  files: string[];
  reason?: string;
}

export type RunMode = "full" | "selective" | "fallback";

export interface SelectionSummary {
  /** Requested by flags: "default" (no flag, v0.2.0 behavior), "full", or "changed-only". */
  requested: "default" | "full" | "changed-only";
  mode: RunMode;
  /** Public feature bucket names that ran (selective mode only). */
  buckets: string[];
  /** Short generic fallback reason (fallback mode only). */
  fallbackReason?: string;
  /** Why a --no-full run could not cover the whole change, so a full run is still needed. */
  fullRunNeeded?: string;
  /** Number of hidden scenarios selected vs total; counts only. */
  selectedCount?: number;
  totalCount?: number;
}

export interface GateCheck {
  name: string;
  passed: boolean;
  observable: string;
}

export interface IosRunReport {
  passed: boolean;
  outcomes: ScenarioOutcome[];
  tamper?: TamperResult;
  simulator?: string;
  selection?: SelectionSummary;
  checks?: GateCheck[];
}
