import fs from "node:fs";
import path from "node:path";
import { evaluateExpectation } from "./assert.js";
import { bootTarget, type BootHandle } from "./boot.js";
import { collectSecretValues } from "./env.js";
import {
  captureFailureScreenshot,
  closeScenarioSession,
  closeSharedBrowser,
  launchSharedBrowser,
  openScenarioSession,
} from "./executors/browser.js";
import { executorTypeForStep, getExecutor } from "./executors/registry.js";
import { fetchHoldoutScenarios, resolveScenarioSource } from "./fetcher.js";
import { builtinVars, interpolateValue } from "./interpolate.js";
import { loadHoldoutConfig, loadScenariosFromDir, parseTimeoutMs } from "./parse.js";
import {
  buildRedactCorpus,
  collectAssertionStrings,
  yamlLeakNeedles,
  type RedactCorpus,
} from "./redact.js";
import { formatCliReport, formatPrComment, summarizeOutcome } from "./report.js";
import { detectConfigTamper } from "./tamper.js";
import type {
  BrowserSessionHandle,
  RunReport,
  Scenario,
  ScenarioOutcome,
  StepResult,
} from "./types.js";

export interface RunOptions {
  target: string;
  scenarios?: string;
  scenariosRepo?: string;
  scenariosSubdir?: string;
  commentKey?: string;
  reportMd?: string;
  reportJson?: string;
  checkTamper?: boolean;
  baseRef?: string;
  allowConfigChange?: boolean;
  repoDir?: string;
  artifactsDir?: string;
}

export interface RunResult {
  exitCode: number;
  report: RunReport;
  cliText: string;
  commentMd: string;
  corpus: RedactCorpus;
}

export async function runHoldout(opts: RunOptions): Promise<RunResult> {
  const targetDir = path.resolve(opts.target);
  const repoDir = path.resolve(opts.repoDir || targetDir);
  const source = resolveScenarioSource({
    scenarios: opts.scenarios,
    scenariosRepo: opts.scenariosRepo,
    scenariosSubdir: opts.scenariosSubdir,
  });

  let fetched: Awaited<ReturnType<typeof fetchHoldoutScenarios>> | undefined;
  let boot: BootHandle | undefined;
  let sharedBrowser: Awaited<ReturnType<typeof launchSharedBrowser>> | undefined;
  const artifactsDir = opts.artifactsDir ? path.resolve(opts.artifactsDir) : undefined;
  const cleanup = async () => {
    if (sharedBrowser) {
      await closeSharedBrowser(sharedBrowser);
      sharedBrowser = undefined;
    }
    if (boot) {
      await boot.stop();
      boot = undefined;
    }
    if (fetched) {
      await fetched.cleanup();
      fetched = undefined;
    }
  };

  const onSignal = () => {
    void cleanup().finally(() => process.exit(1));
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  try {
    const tamper = opts.checkTamper
      ? await detectConfigTamper({
          repoDir,
          baseRef: opts.baseRef,
          approved: opts.allowConfigChange,
        })
      : { flagged: false, approved: true, files: [] };

    fetched = await fetchHoldoutScenarios({
      localPath: source.localPath,
      bundleB64: source.bundleB64,
      subdir: source.subdir,
      repo: source.repo,
      token: source.token,
      deployKeyPath: source.deployKeyPath,
      targetDir,
    });

    const scenarios = loadScenariosFromDir(fetched.dir);
    const config = loadHoldoutConfig(targetDir);
    const corpus = buildCorpus(scenarios, fetched.dir, source.localPath, source.repo);

    if (tamper.flagged && !tamper.approved) {
      const report: RunReport = {
        passed: false,
        outcomes: [],
        tamper: { flagged: true, approved: false },
      };
      return finish(report, corpus, opts);
    }

    boot = await bootTarget(targetDir, config);
    const timeoutMs = parseTimeoutMs(config.boot?.timeout, 30_000);
    const outcomes: ScenarioOutcome[] = [];
    if (scenarios.some((scenario) => scenarioNeedsBrowser(scenario))) {
      sharedBrowser = await launchSharedBrowser();
    }

    for (const scenario of scenarios) {
      const outcome = await runScenario(scenario, {
        targetDir,
        baseUrl: boot.baseUrl,
        port: boot.port,
        timeoutMs,
        targetEnv: config.boot?.env ?? {},
        artifactsDir,
        sharedBrowser,
      });
      outcomes.push(outcome);
    }

    const report: RunReport = {
      passed: outcomes.every((o) => o.passed),
      outcomes,
      tamper: tamper.flagged ? { flagged: true, approved: tamper.approved } : undefined,
    };
    return finish(report, corpus, opts);
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await cleanup();
  }
}

async function runScenario(
  scenario: Scenario,
  ctx: {
    targetDir: string;
    baseUrl: string;
    port: number;
    timeoutMs: number;
    targetEnv: Record<string, string>;
    artifactsDir?: string;
    sharedBrowser?: Awaited<ReturnType<typeof launchSharedBrowser>>;
  },
): Promise<ScenarioOutcome> {
  const vars = builtinVars({
    ...(scenario.vars ? interpolateValue(scenario.vars, builtinVars()) : {}),
    baseUrl: ctx.baseUrl,
    port: String(ctx.port),
  });
  // Re-interpolate scenario vars now that unique/baseUrl exist.
  if (scenario.vars) {
    Object.assign(vars, interpolateValue(scenario.vars, vars));
  }

  const results: StepResult[] = [];
  const artifacts: string[] = [];
  const stepIndexByName = new Map<string, number>();
  let session: BrowserSessionHandle | undefined;
  let lastIndex = 0;

  try {
    if (scenarioNeedsBrowser(scenario)) {
      if (!ctx.sharedBrowser) {
        return summarizeOutcome(scenario.name, false, scenario.observable_failure);
      }
      session = await openScenarioSession(ctx.sharedBrowser);
    }

    for (const [index, step] of scenario.steps.entries()) {
      lastIndex = index;
      const type = executorTypeForStep(step);
      const executor = getExecutor(type);
      if (!executor) {
        return await failScenario(scenario, results, artifacts, session, ctx.artifactsDir, lastIndex);
      }
      const result = await executor.run(step, {
        targetDir: ctx.targetDir,
        baseUrl: ctx.baseUrl,
        vars,
        timeoutMs: ctx.timeoutMs,
        targetEnv: ctx.targetEnv,
        artifactsDir: ctx.artifactsDir,
        scenarioName: scenario.name,
        stepIndex: index,
        browserSession: session,
      });
      results.push(result);
      if (result.kind === "browser" && result.screenshotPath) {
        artifacts.push(result.screenshotPath);
      }
      const key = step.id || step.name;
      if (key) stepIndexByName.set(key, index);
    }

    const passed = scenario.expect.every((exp) =>
      evaluateExpectation(exp, results, stepIndexByName, vars),
    );
    if (!passed) {
      return await failScenario(scenario, results, artifacts, session, ctx.artifactsDir, lastIndex);
    }
    return withArtifacts(summarizeOutcome(scenario.name, true), artifacts);
  } catch {
    return await failScenario(scenario, results, artifacts, session, ctx.artifactsDir, lastIndex);
  } finally {
    await closeScenarioSession(session);
  }
}

async function failScenario(
  scenario: Scenario,
  results: StepResult[],
  artifacts: string[],
  session: BrowserSessionHandle | undefined,
  artifactsDir: string | undefined,
  stepIndex: number,
): Promise<ScenarioOutcome> {
  const failureShot = await captureFailureScreenshot(session, artifactsDir, scenario.name, stepIndex);
  if (failureShot) artifacts.push(failureShot);
  return withArtifacts(
    summarizeOutcome(
      scenario.name,
      false,
      scenario.observable_failure || observableFromRuntime(results),
    ),
    artifacts,
  );
}

function withArtifacts(outcome: ScenarioOutcome, artifacts: string[]): ScenarioOutcome {
  return artifacts.length > 0 ? { ...outcome, artifacts: [...artifacts] } : outcome;
}

function scenarioNeedsBrowser(scenario: Scenario): boolean {
  return scenario.target === "browser" || scenario.steps.some((step) => Boolean(step.browser));
}

function observableFromRuntime(results: StepResult[]): string {
  const last = results[results.length - 1];
  if (!last) {
    return "target did not produce an observable result";
  }
  if (last.kind === "http") {
    return `HTTP request returned status ${last.status}`;
  }
  if (last.kind === "cli") {
    return `CLI command exited ${last.exitCode}`;
  }
  return "browser flow did not match the expected page state";
}

function buildCorpus(
  scenarios: Scenario[],
  isolatedDir: string,
  localPath?: string,
  repo?: string,
): RedactCorpus {
  const yamlSources: string[] = [];
  const assertionStrings: string[] = [];
  const paths: string[] = [isolatedDir];
  if (localPath) {
    paths.push(path.resolve(localPath), localPath);
  }
  if (repo) {
    paths.push(repo);
  }

  const publicStrings: string[] = [];
  for (const scenario of scenarios) {
    paths.push(scenario.sourcePath, path.basename(scenario.sourcePath));
    publicStrings.push(scenario.name, scenario.observable_failure || "");
    yamlSources.push(scenario.sourceText, ...yamlLeakNeedles(scenario.sourceText, [
      scenario.name,
      scenario.observable_failure || "",
    ]));
    collectAssertionStrings(scenario.expect, assertionStrings);
    collectAssertionStrings(scenario.steps, assertionStrings);
  }

  const corpus = buildRedactCorpus({
    secrets: collectSecretValues(),
    paths,
    yamlSources,
    assertionStrings,
  });
  corpus.yamlSources = corpus.yamlSources.filter((needle) => !isPublicNeedle(needle, publicStrings));
  corpus.assertionStrings = corpus.assertionStrings.filter(
    (needle) => !isPublicNeedle(needle, publicStrings),
  );
  return corpus;
}

function isPublicNeedle(needle: string, publicStrings: string[]): boolean {
  return publicStrings.some((item) => item && (item.includes(needle) || needle.includes(item)));
}

function finish(report: RunReport, corpus: RedactCorpus, opts: RunOptions): RunResult {
  const cliText = formatCliReport(report, corpus);
  const commentMd = formatPrComment(report, corpus, opts.commentKey || process.env.HOLDOUT_COMMENT_KEY);
  if (opts.reportMd) {
    fs.writeFileSync(opts.reportMd, commentMd, "utf8");
  }
  if (opts.reportJson) {
    fs.writeFileSync(
      opts.reportJson,
      JSON.stringify(
        {
          passed: report.passed,
          outcomes: report.outcomes.map((outcome) => ({
            name: outcome.name,
            passed: outcome.passed,
            observable: outcome.observable,
            artifacts: outcome.artifacts ?? [],
          })),
          tamper: report.tamper ?? null,
        },
        null,
        2,
      ),
      "utf8",
    );
  }
  return {
    exitCode: report.passed ? 0 : 1,
    report,
    cliText,
    commentMd,
    corpus,
  };
}
