import fs from "node:fs";
import path from "node:path";
import {
  cleanupTempDir,
  copyDirectoryIsolated,
  createIsolatedTempDir,
  extractBundle,
} from "./bundle.js";
import { loadIosHoldoutConfig, loadIosHoldoutConfigFile, loadScenarioManifest } from "./config.js";
import { loadGithubContext, maintainerApprovedConfigChange } from "./github.js";
import {
  NO_SCENARIOS_MESSAGE,
  preflightLocalMacOS,
  resolveScenarioSource,
} from "./local.js";
import { buildRedactCorpus, collectSwiftLeakNeedles, redactText } from "./redact.js";
import { formatCliReport, formatPrComment } from "./report.js";
import {
  bootSimulator,
  discoverSimulator,
  installApp,
  runCommand,
  teardownSimulator,
} from "./simulator.js";
import { detectConfigTamper } from "./tamper.js";
import type {
  GateCheck,
  IosRunReport,
  ScenarioOutcome,
  SelectionSummary,
  TamperResult,
} from "./types.js";
import {
  FALLBACK_REASONS,
  filterScenariosByLabels,
  listChangedFiles,
  manifestHasTags,
  selectFeaturesForChanges,
  selectFeaturesWithoutFull,
} from "./selector.js";
import { buildOnlyTestingArgs } from "./scenario-filter.js";
import { validateSealedLaunchArguments } from "./sealed-launch.js";
import { checkSealedLaunchGuards, findReleaseBinaries, scanReleaseBinaries } from "./release-safety.js";
import { readXcresultOutcomes } from "./xcresult.js";

export interface RunIosHoldoutOptions {
  targetDir: string;
  repoDir: string;
  /** Run on a developer Mac: preflight toolchain, ignore GitHub context. */
  local?: boolean;
  /** Explicit holdout.config.yml path (defaults to <targetDir>/holdout.config.yml). */
  configPath?: string;
  /** Local folder of hidden scenarios; copied into the isolated temp dir. */
  scenariosLocalDir?: string;
  /** File holding the base64 (or raw .tgz) scenario bundle. */
  bundleFile?: string;
  /** Public demo fallback scenarios folder. */
  scenariosDir?: string;
  scenariosB64?: string;
  scenariosSubdir?: string;
  baseRef?: string;
  checkTamper?: boolean;
  reportMdPath?: string;
  /** Extra Markdown report destination (redacted, without the PR comment marker). */
  reportOutPath?: string;
  commentKey?: string;
  /** Simulator device name override. */
  device?: string;
  /** iOS version override. */
  os?: string;
  /** Skip erasing the Simulator at the end of the run. */
  keepSimulator?: boolean;
  /** Run only hidden scenarios for features changed since selectionBaseRef. */
  changedOnly?: boolean;
  /** Run every hidden scenario; wins over changedOnly. */
  full?: boolean;
  /** With changedOnly: never fall back to every scenario. Fails if nothing can be selected. */
  noFull?: boolean;
  /** Base ref for --changed-only (default "main"). */
  selectionBaseRef?: string;
  /** Also build Release and scan the binary for sealed launch state strings. */
  releaseCheck?: boolean;
  deps?: Partial<RunDeps>;
}

export interface RunDeps {
  preflight: () => Promise<void>;
  discoverSimulator: typeof discoverSimulator;
  bootSimulator: typeof bootSimulator;
  installApp: typeof installApp;
  teardownSimulator: typeof teardownSimulator;
  runCommand: typeof runCommand;
  readXcresultOutcomes: typeof readXcresultOutcomes;
  listChangedFiles: typeof listChangedFiles;
}

const DEFAULT_DEPS: RunDeps = {
  preflight: () => preflightLocalMacOS(),
  discoverSimulator,
  bootSimulator,
  installApp,
  teardownSimulator,
  runCommand,
  readXcresultOutcomes,
  listChangedFiles,
};

export interface RunIosHoldoutResult {
  report: IosRunReport;
  cliText: string;
  prCommentMd: string;
}

export async function runIosHoldout(opts: RunIosHoldoutOptions): Promise<RunIosHoldoutResult> {
  const deps: RunDeps = { ...DEFAULT_DEPS, ...opts.deps };
  const local = Boolean(opts.local);
  if (local) {
    await deps.preflight();
  }

  const targetDir = path.resolve(opts.targetDir);
  const repoDir = path.resolve(opts.repoDir);
  const loaded = opts.configPath
    ? loadIosHoldoutConfigFile(path.resolve(opts.configPath))
    : loadIosHoldoutConfig(targetDir);
  const config = {
    ...loaded,
    simulatorDevice: opts.device?.trim() || loaded.simulatorDevice,
    iosVersion: opts.os?.trim() || loaded.iosVersion,
  };

  let tamper: TamperResult | undefined;
  if (opts.checkTamper) {
    const ghCtx = local ? null : loadGithubContext();
    const approved = ghCtx
      ? await maintainerApprovedConfigChange(ghCtx)
      : process.env.HOLDOUT_CONFIG_APPROVED === "true";
    tamper = await detectConfigTamper({ repoDir, baseRef: opts.baseRef, approved });
  }

  const source = resolveScenarioSource(
    {
      scenariosLocalDir: opts.scenariosLocalDir,
      bundleFile: opts.bundleFile,
      scenariosB64: opts.scenariosB64,
      scenariosDir: opts.scenariosDir,
    },
    process.env,
  );
  const bundleB64 = source.kind === "bundle" ? source.b64 : "";
  const subdir = opts.scenariosSubdir || process.env.HOLDOUT_SCENARIOS_SUBDIR || "";

  const tempDir = createIsolatedTempDir(repoDir, "holdout-ios-");
  const scenariosRoot = path.join(tempDir, "scenarios");
  fs.mkdirSync(scenariosRoot, { mode: 0o700, recursive: true });

  let simUdid: string | null = null;
  let simLabel = config.simulatorDevice;
  let outcomes: ScenarioOutcome[] = [];
  let publicAllow: string[] = [];

  const emergencyCleanup = () => {
    cleanupTempDir(tempDir);
  };
  process.once("SIGINT", emergencyCleanup);
  process.once("SIGTERM", emergencyCleanup);

  try {
    if (source.kind === "bundle") {
      await extractBundle(source.b64, scenariosRoot);
    } else if (source.kind === "local-dir" || source.kind === "fallback-dir") {
      copyDirectoryIsolated(source.dir, scenariosRoot);
    } else {
      throw new Error(NO_SCENARIOS_MESSAGE);
    }

    const activeScenarioDir = subdir ? path.join(scenariosRoot, subdir) : scenariosRoot;
    const manifest = loadScenarioManifest(activeScenarioDir);
    publicAllow = Object.values(manifest.scenarios).flatMap((entry) => [
      entry.name,
      entry.observable_failure,
    ]);

    const corpus = buildRedactCorpus({
      secrets: [
        bundleB64,
        process.env.HOLDOUT_IOS_SCENARIOS_B64 || "",
        process.env.HOLDOUT_SCENARIOS_B64 || "",
        process.env.GITHUB_TOKEN || "",
        process.env.GH_TOKEN || "",
      ],
      paths: [tempDir, scenariosRoot, activeScenarioDir],
      swiftSources: collectSwiftLeakNeedles(activeScenarioDir, publicAllow),
    });

    const checks: GateCheck[] = [];
    const sealedStates = config.sealedLaunchStates;
    const hasSealed = Boolean(sealedStates && Object.keys(sealedStates).length > 0);

    // Sealed launch validator: hidden scenarios may only pass declared launch arguments.
    const sealedValidation = validateSealedLaunchArguments(activeScenarioDir, sealedStates);
    if (!sealedValidation.ok) {
      checks.push({
        name: "sealed-launch-arguments",
        passed: false,
        observable: "a hidden scenario passes a launch argument that is not declared in sealedLaunchStates",
      });
    }

    // Release-safety gate: sealed launch handler must be compiled only under #if DEBUG.
    if (hasSealed) {
      const guard = checkSealedLaunchGuards(targetDir, sealedStates);
      checks.push({ name: "sealed-launch-debug-guard", passed: guard.passed, observable: guard.observable });
    }

    // Selection: decide full vs selective.
    const selection = await decideSelection({
      opts,
      repoDir,
      targetDir,
      featureMap: config.featureMap,
      manifest,
      scenarioDir: activeScenarioDir,
      listChanged: deps.listChangedFiles,
    });

    const gateFailed = checks.some((c) => !c.passed);
    if (gateFailed) {
      const report: IosRunReport = {
        passed: false,
        outcomes: [],
        tamper,
        selection: selection.summary,
        checks,
      };
      return finishReport(report, opts, corpus);
    }


    // 1. Discover and pre-boot clean iOS Simulator
    const sim = await deps.discoverSimulator(config.simulatorDevice, config.iosVersion);
    simUdid = sim.udid;
    simLabel = sim.name;
    await deps.bootSimulator(sim.udid);

    // 2. Ensure target Xcode project exists (generate via xcodegen if project.yml is used)
    await ensureXcodeProject(targetDir, config.project, deps.runCommand);

    // 3. Build PR app for Simulator (unsigned)
    const appDerivedData = path.join(tempDir, "AppDerivedData");
    const buildArgs = [
      "build",
      ...(config.workspace
        ? ["-workspace", path.resolve(targetDir, config.workspace)]
        : ["-project", path.resolve(targetDir, config.project!)]),
      "-scheme",
      config.scheme,
      "-destination",
      `id=${sim.udid}`,
      "-derivedDataPath",
      appDerivedData,
      "CODE_SIGNING_ALLOWED=NO",
    ];
    const buildRes = await deps.runCommand("xcodebuild", buildArgs, {
      cwd: targetDir,
      allowFailure: true,
    });
    if (buildRes.code !== 0) {
      const detail = local ? `\n${redactText(tailLines(buildRes.stdout + "\n" + buildRes.stderr, 40), corpus)}` : "";
      throw new Error(`App build failed for scheme "${config.scheme}"${detail}`);
    }

    // 4. Locate built .app and install onto Simulator
    const appPath = findBuiltApp(appDerivedData);
    await deps.installApp(sim.udid, appPath);

    // 5. Prepare and run standalone external XCUITest project strictly outside workspace
    const testProjectName = manifest.project || "HoldoutUITests.xcodeproj";
    await ensureXcodeProject(activeScenarioDir, testProjectName, deps.runCommand);

    const xcresultPath = path.join(tempDir, "results.xcresult");
    const testDerivedData = path.join(tempDir, "TestDerivedData");
    const testArgs = [
      "test",
      "-project",
      path.join(activeScenarioDir, testProjectName),
      "-scheme",
      manifest.scheme,
      "-destination",
      `id=${sim.udid}`,
      "-derivedDataPath",
      testDerivedData,
      "-resultBundlePath",
      xcresultPath,
      ...(selection.onlyTesting ?? []),
      "CODE_SIGNING_ALLOWED=NO",
    ];

    const testRes = await deps.runCommand("xcodebuild", testArgs, {
      cwd: activeScenarioDir,
      env: {
        ...process.env,
        TEST_RUNNER_HOLDOUT_TARGET_BUNDLE_ID: config.bundleId,
      },
      allowFailure: true,
    });

    outcomes = await deps.readXcresultOutcomes(
      xcresultPath,
      `${testRes.stdout}\n${testRes.stderr}`,
      manifest,
      corpus,
    );

    if (outcomes.length === 0) {
      outcomes = [
        {
          name: "ios-holdout-execution",
          passed: false,
          observable: "external XCUITest suite did not produce any test case results",
        },
      ];
    }

    // Optional Release build / symbol check.
    if (hasSealed && (opts.releaseCheck || config.releaseSafety?.releaseBuildCheck)) {
      checks.push(await runReleaseBuildCheck({
        targetDir,
        config,
        tempDir,
        simUdid: sim.udid,
        states: sealedStates!,
        exec: deps.runCommand,
      }));
    } else if (!hasSealed && opts.releaseCheck) {
      // Nothing declared: nothing to check.
    }

    const tamperFailed = Boolean(tamper?.flagged && !tamper.approved);
    const passed = !tamperFailed && outcomes.every((o) => o.passed) && checks.every((c) => c.passed);
    const report: IosRunReport = {
      passed,
      outcomes,
      tamper,
      simulator: simLabel,
      selection: selection.summary,
      ...(checks.length > 0 ? { checks } : {}),
    };

    return finishReport(report, opts, corpus);
  } finally {
    process.off("SIGINT", emergencyCleanup);
    process.off("SIGTERM", emergencyCleanup);
    await deps.teardownSimulator(simUdid, { erase: !opts.keepSimulator });
    cleanupTempDir(tempDir);
  }
}

function tailLines(text: string, count: number): string {
  return text.split(/\r?\n/).filter(Boolean).slice(-count).join("\n");
}

async function ensureXcodeProject(
  dir: string,
  projectRel: string | undefined,
  exec: typeof runCommand,
): Promise<void> {
  if (!projectRel) return;
  const projectPath = path.resolve(dir, projectRel);
  if (fs.existsSync(projectPath)) return;
  const projectYml = path.join(dir, "project.yml");
  if (!fs.existsSync(projectYml)) {
    throw new Error(`Xcode project not found at ${projectPath} and no project.yml present`);
  }
  try {
    await exec("xcodegen", ["generate", "--spec", projectYml], { cwd: dir });
  } catch (err) {
    if (err instanceof Error && /ENOENT/.test(err.message)) {
      throw new Error("xcodegen was not found. Install it with: brew install xcodegen");
    }
    throw err;
  }
}

function findBuiltApp(derivedDataDir: string): string {
  const productsDir = path.join(derivedDataDir, "Build", "Products", "Debug-iphonesimulator");
  if (!fs.existsSync(productsDir)) {
    throw new Error("Built iOS Simulator products directory not found");
  }
  const appEntry = fs
    .readdirSync(productsDir, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && entry.name.endsWith(".app"));
  if (!appEntry) {
    throw new Error("No built .app bundle found in Debug-iphonesimulator");
  }
  return path.join(productsDir, appEntry.name);
}

function finishReport(
  report: IosRunReport,
  opts: RunIosHoldoutOptions,
  corpus: ReturnType<typeof buildRedactCorpus>,
): RunIosHoldoutResult {
  const cliText = formatCliReport(report, corpus);
  const prCommentMd = formatPrComment(report, corpus, opts.commentKey || process.env.HOLDOUT_COMMENT_KEY);

  if (opts.reportMdPath) {
    fs.mkdirSync(path.dirname(path.resolve(opts.reportMdPath)), { recursive: true });
    fs.writeFileSync(opts.reportMdPath, prCommentMd, "utf8");
  }
  if (opts.reportOutPath) {
    fs.mkdirSync(path.dirname(path.resolve(opts.reportOutPath)), { recursive: true });
    const markdown = prCommentMd.replace(/^<!-- holdout-verify-report[^>]*-->\n/, "");
    fs.writeFileSync(opts.reportOutPath, markdown, "utf8");
  }
  return { report, cliText, prCommentMd };
}

interface SelectionDecision {
  summary?: SelectionSummary;
  onlyTesting?: string[];
}

async function decideSelection(input: {
  opts: RunIosHoldoutOptions;
  repoDir: string;
  targetDir: string;
  featureMap: import("./types.js").FeatureMap | undefined;
  manifest: import("./types.js").IosScenarioManifest;
  scenarioDir: string;
  listChanged: typeof listChangedFiles;
}): Promise<SelectionDecision> {
  const { opts } = input;
  const total = Object.keys(input.manifest.scenarios).length;
  if (opts.full) {
    const summary: SelectionSummary = { requested: "full", mode: "full", buckets: [] };
    if (opts.changedOnly) {
      summary.mode = "fallback";
      summary.fallbackReason = FALLBACK_REASONS.fullFlag;
    }
    return { summary };
  }
  if (!opts.changedOnly) {
    return { summary: { requested: "default", mode: "full", buckets: [] } };
  }
  const fallback = (reason: string): SelectionDecision => {
    if (opts.noFull) {
      throw new Error(`--no-full could not select any scenarios: ${reason}. Nothing was tested.`);
    }
    return { summary: { requested: "changed-only", mode: "fallback", buckets: [], fallbackReason: reason } };
  };
  if (!input.featureMap) return fallback(FALLBACK_REASONS.noFeatureMap);

  let changed;
  try {
    changed = await input.listChanged(input.repoDir, opts.selectionBaseRef || "main");
  } catch {
    return fallback(FALLBACK_REASONS.diff);
  }
  if (!changed.ok) return fallback(changed.error === "base-ref" ? FALLBACK_REASONS.baseRef : FALLBACK_REASONS.diff);

  const rel = path.relative(input.repoDir, input.targetDir);
  const targetPrefix = rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? rel.split(path.sep).join("/") : "";
  const { buckets, labels, fullRunNeeded, fallbackReason } = pickFeatures(
    changed.files,
    input.featureMap,
    targetPrefix,
    Boolean(opts.noFull),
  );
  if (fallbackReason) return fallback(fallbackReason);

  if (!manifestHasTags(input.manifest)) return fallback(FALLBACK_REASONS.noTags);
  const selected = filterScenariosByLabels(input.manifest, labels);
  if (selected.length === 0) return fallback(FALLBACK_REASONS.zeroScenarios);
  const onlyTesting = buildOnlyTestingArgs(selected, input.manifest, input.scenarioDir);
  if (!onlyTesting) return fallback(FALLBACK_REASONS.untargetable);
  return {
    onlyTesting,
    summary: {
      requested: "changed-only",
      mode: "selective",
      buckets,
      ...(fullRunNeeded ? { fullRunNeeded } : {}),
      selectedCount: selected.length,
      totalCount: total,
    },
  };
}

function pickFeatures(
  files: string[],
  featureMap: import("./types.js").FeatureMap,
  targetPrefix: string,
  noFull: boolean,
): { buckets: string[]; labels: string[]; fullRunNeeded?: string; fallbackReason?: string } {
  if (noFull) return selectFeaturesWithoutFull(files, featureMap, targetPrefix);
  const picked = selectFeaturesForChanges(files, featureMap, targetPrefix);
  return {
    buckets: picked.buckets,
    labels: picked.labels,
    fallbackReason: picked.full ? (picked.reason ?? FALLBACK_REASONS.unmapped) : undefined,
  };
}

async function runReleaseBuildCheck(input: {
  targetDir: string;
  config: { scheme: string; project?: string; workspace?: string };
  tempDir: string;
  simUdid: string;
  states: NonNullable<import("./types.js").IosHoldoutConfig["sealedLaunchStates"]>;
  exec: typeof runCommand;
}): Promise<GateCheck> {
  const dd = path.join(input.tempDir, "ReleaseDerivedData");
  const args = [
    "build",
    ...(input.config.workspace
      ? ["-workspace", path.resolve(input.targetDir, input.config.workspace)]
      : ["-project", path.resolve(input.targetDir, input.config.project!)]),
    "-scheme",
    input.config.scheme,
    "-configuration",
    "Release",
    "-destination",
    `id=${input.simUdid}`,
    "-derivedDataPath",
    dd,
    "CODE_SIGNING_ALLOWED=NO",
  ];
  const res = await input.exec("xcodebuild", args, { cwd: input.targetDir, allowFailure: true });
  const binaries = res.code === 0 ? findReleaseBinaries(dd) : [];
  if (res.code !== 0 || binaries.length === 0) {
    return { name: "sealed-launch-release-build", passed: false, observable: "Release build for the sealed launch check did not produce an app binary" };
  }
  const scan = scanReleaseBinaries({ binaries: binaries.map((b) => fs.readFileSync(b)), states: input.states });
  return { name: "sealed-launch-release-build", passed: scan.passed, observable: scan.observable };
}
