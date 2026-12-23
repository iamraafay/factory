import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type {
  BrowserAction,
  BrowserStep,
  BrowserWaitState,
  Expectation,
  HoldoutConfig,
  Scenario,
  Step,
  TargetKind,
} from "./types.js";

const TARGETS = new Set<TargetKind>(["http", "cli", "browser"]);
const BROWSER_ACTIONS = new Set<BrowserAction>(["goto", "click", "fill", "wait_for", "text", "screenshot"]);
const WAIT_STATES = new Set<BrowserWaitState>(["attached", "detached", "visible", "hidden"]);

export function parseTimeoutMs(value: number | string | undefined, fallbackMs: number): number {
  if (value === undefined || value === null || value === "") {
    return fallbackMs;
  }
  if (typeof value === "number") {
    return value > 1000 ? value : value * 1000;
  }
  const trimmed = String(value).trim();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)(ms|s|m)?$/i);
  if (!match) {
    throw new Error("Invalid timeout value");
  }
  const amount = Number(match[1]);
  const unit = (match[2] || "s").toLowerCase();
  if (unit === "ms") return amount;
  if (unit === "m") return amount * 60_000;
  return amount * 1000;
}

export function loadHoldoutConfig(targetDir: string): HoldoutConfig {
  const configPath = path.join(targetDir, "holdout.config.yml");
  if (!fs.existsSync(configPath)) {
    throw new Error("Target is missing holdout.config.yml");
  }
  const raw = YAML.parse(fs.readFileSync(configPath, "utf8")) ?? {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("holdout.config.yml must be a mapping");
  }
  return raw as HoldoutConfig;
}

export function loadScenariosFromDir(dir: string): Scenario[] {
  const files = listScenarioFiles(dir);
  if (files.length === 0) {
    throw new Error("No scenario files found");
  }
  return files.map((file) => parseScenarioFile(file));
}

export function listScenarioFiles(dir: string): string[] {
  const out: string[] = [];
  walk(dir, out);
  return out.sort();
}

function walk(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) {
      out.push(full);
    }
  }
}

export function parseScenarioFile(filePath: string): Scenario {
  const sourceText = fs.readFileSync(filePath, "utf8");
  const doc = YAML.parse(sourceText);
  return parseScenarioDoc(doc, filePath, sourceText);
}

export function parseScenarioDoc(doc: unknown, sourcePath: string, sourceText: string): Scenario {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    throw new Error("Scenario file must be a mapping");
  }
  const raw = doc as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) {
    throw new Error("Scenario is missing name");
  }
  const target = raw.target;
  if (typeof target !== "string" || !TARGETS.has(target as TargetKind)) {
    throw new Error(`Scenario ${name} has an invalid target`);
  }
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) {
    throw new Error(`Scenario ${name} must include steps`);
  }
  if (!Array.isArray(raw.expect) || raw.expect.length === 0) {
    throw new Error(`Scenario ${name} must include expect`);
  }

  const steps = raw.steps.map((step, index) => parseStep(step, name, index));
  const expect = raw.expect.map((item, index) => parseExpect(item, name, index));
  const vars =
    raw.vars && typeof raw.vars === "object" && !Array.isArray(raw.vars)
      ? Object.fromEntries(
          Object.entries(raw.vars as Record<string, unknown>).map(([k, v]) => [k, String(v)]),
        )
      : undefined;

  return {
    name,
    target: target as TargetKind,
    observable_failure:
      typeof raw.observable_failure === "string" ? raw.observable_failure : undefined,
    vars,
    steps,
    expect,
    sourcePath,
    sourceText,
  };
}

function parseStep(step: unknown, scenarioName: string, index: number): Step {
  if (!step || typeof step !== "object" || Array.isArray(step)) {
    throw new Error(`Scenario ${scenarioName} step ${index} is invalid`);
  }
  const raw = step as Record<string, unknown>;
  const parsed: Step = {
    id: typeof raw.id === "string" ? raw.id : undefined,
    name: typeof raw.name === "string" ? raw.name : undefined,
  };
  if (raw.http) parsed.http = raw.http as Step["http"];
  if (raw.cli) parsed.cli = raw.cli as Step["cli"];
  if (raw.browser) parsed.browser = parseBrowserStep(raw.browser, scenarioName, index);
  if (!parsed.http && !parsed.cli && !parsed.browser) {
    throw new Error(`Scenario ${scenarioName} step ${index} has no executor`);
  }
  return parsed;
}

function parseBrowserStep(raw: unknown, scenarioName: string, index: number): BrowserStep {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Scenario ${scenarioName} step ${index} has an invalid browser action`);
  }
  const spec = raw as Record<string, unknown>;
  const action = spec.action;
  if (typeof action !== "string" || !BROWSER_ACTIONS.has(action as BrowserAction)) {
    throw new Error(`Scenario ${scenarioName} step ${index} has an invalid browser action`);
  }
  const parsed: BrowserStep = { action: action as BrowserAction };
  if (typeof spec.url === "string") parsed.url = spec.url;
  if (typeof spec.selector === "string") parsed.selector = spec.selector;
  if (typeof spec.value === "string") parsed.value = spec.value;
  if (typeof spec.text === "string") parsed.text = spec.text;
  if (typeof spec.state === "string") {
    if (!WAIT_STATES.has(spec.state as BrowserWaitState)) {
      throw new Error(`Scenario ${scenarioName} step ${index} has an invalid wait state`);
    }
    parsed.state = spec.state as BrowserWaitState;
  }
  if (typeof spec.full_page === "boolean") parsed.full_page = spec.full_page;
  if (typeof spec.timeout_ms === "number") parsed.timeout_ms = spec.timeout_ms;
  if (spec.extract && typeof spec.extract === "object" && !Array.isArray(spec.extract)) {
    parsed.extract = Object.fromEntries(
      Object.entries(spec.extract as Record<string, unknown>).map(([k, v]) => [k, String(v)]),
    );
  }
  return parsed;
}

function parseExpect(item: unknown, scenarioName: string, index: number): Expectation {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`Scenario ${scenarioName} expect ${index} is invalid`);
  }
  const raw = item as Record<string, unknown>;
  const parsed = { ...(raw as Expectation) };
  if (raw.url_contains !== undefined && typeof raw.url_contains !== "string") {
    throw new Error(`Scenario ${scenarioName} expect ${index} has an invalid url_contains`);
  }
  if (raw.visible !== undefined && typeof raw.visible !== "boolean") {
    throw new Error(`Scenario ${scenarioName} expect ${index} has an invalid visible flag`);
  }
  if (raw.dom_text !== undefined && typeof raw.dom_text !== "string") {
    throw new Error(`Scenario ${scenarioName} expect ${index} has an invalid dom_text`);
  }
  return parsed;
}
