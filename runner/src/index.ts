export { runHoldout } from "./run.js";
export { fetchHoldoutScenarios, resolveScenarioSource } from "./fetcher.js";
export { bootTarget } from "./boot.js";
export { detectConfigTamper, isProtectedPath } from "./tamper.js";
export { redactText, buildRedactCorpus, containsLeak, yamlLeakNeedles } from "./redact.js";
export { formatCliReport, formatPrComment, COMMENT_MARKER } from "./report.js";
export { parseScenarioFile, loadHoldoutConfig, loadScenariosFromDir } from "./parse.js";
export { registerExecutor } from "./executors/registry.js";
export type { Scenario, HoldoutConfig, RunReport } from "./types.js";
