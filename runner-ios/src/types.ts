export interface IosHoldoutConfig {
  platform?: "ios";
  scheme: string;
  project?: string;
  workspace?: string;
  bundleId: string;
  simulatorDevice: string;
  iosVersion?: string;
  accessibilityContract?: Record<string, string>;
}

export interface ScenarioManifestEntry {
  name: string;
  observable_failure: string;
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

export interface IosRunReport {
  passed: boolean;
  outcomes: ScenarioOutcome[];
  tamper?: TamperResult;
  simulator?: string;
}
