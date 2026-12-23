export type TargetKind = "http" | "cli" | "browser";

export interface HttpStep {
  method: string;
  path: string;
  headers?: Record<string, string>;
  json?: unknown;
  body?: string;
  extract?: Record<string, string>;
}

export interface CliStep {
  cmd: string;
  cwd?: string;
  env?: Record<string, string>;
  timeout_ms?: number;
  extract?: Record<string, string>;
}

export type BrowserAction = "goto" | "click" | "fill" | "wait_for" | "text" | "screenshot";

export type BrowserWaitState = "attached" | "detached" | "visible" | "hidden";

export interface BrowserStep {
  action: BrowserAction;
  url?: string;
  selector?: string;
  value?: string;
  text?: string;
  state?: BrowserWaitState;
  full_page?: boolean;
  timeout_ms?: number;
  extract?: Record<string, string>;
}

export interface Step {
  id?: string;
  name?: string;
  http?: HttpStep;
  cli?: CliStep;
  browser?: BrowserStep;
}

export interface Expectation {
  step?: string | number;
  status?: number;
  json_path?: string;
  equals?: unknown;
  contains?: unknown;
  body_contains?: string;
  exit_code?: number;
  stdout_contains?: string;
  stdout_equals?: string;
  stderr_contains?: string;
  dom_text?: string;
  url_contains?: string;
  visible?: boolean;
  screenshot?: boolean;
}

export interface Scenario {
  name: string;
  target: TargetKind;
  observable_failure?: string;
  vars?: Record<string, string>;
  steps: Step[];
  expect: Expectation[];
  /** Internal only. Never emit in reports. */
  sourcePath: string;
  /** Internal only. Never emit in reports. */
  sourceText: string;
}

export interface HealthcheckConfig {
  http?: string;
  url?: string;
  cmd?: string;
  expect_status?: number;
}

export interface DockerConfig {
  enabled?: boolean;
  image?: string;
}

export interface BootConfig {
  cmd?: string;
  cwd?: string;
  timeout?: number | string;
  port?: number;
  env?: Record<string, string>;
  healthcheck?: string | HealthcheckConfig;
  docker?: boolean | DockerConfig;
}

export interface HoldoutConfig {
  boot?: BootConfig;
  base_url?: string;
}

export interface HttpResult {
  kind: "http";
  status: number;
  bodyText: string;
  json: unknown;
  headers: Record<string, string>;
}

export interface CliResult {
  kind: "cli";
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface BrowserResult {
  kind: "browser";
  text?: string;
  screenshot?: boolean;
  screenshotPath?: string;
  url?: string;
  title?: string;
  visible?: boolean;
}

/** Opaque per-scenario Playwright session. Owned by the browser executor. */
export interface BrowserSessionHandle {
  readonly kind: "browser-session";
}

export type StepResult = HttpResult | CliResult | BrowserResult;

export interface ScenarioOutcome {
  name: string;
  passed: boolean;
  observable: string;
  artifacts?: string[];
}

export interface RunReport {
  passed: boolean;
  outcomes: ScenarioOutcome[];
  tamper?: {
    flagged: boolean;
    approved: boolean;
  };
}

export interface ExecutorContext {
  targetDir: string;
  baseUrl: string;
  vars: Record<string, string>;
  timeoutMs: number;
  targetEnv?: Record<string, string>;
  artifactsDir?: string;
  scenarioName?: string;
  stepIndex?: number;
  browserSession?: BrowserSessionHandle;
}

export interface Executor {
  type: string;
  run(step: Step, ctx: ExecutorContext): Promise<StepResult>;
}
