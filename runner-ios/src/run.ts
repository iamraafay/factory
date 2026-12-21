import fs from "node:fs";
import path from "node:path";
import {
  cleanupTempDir,
  copyDirectoryIsolated,
  createIsolatedTempDir,
  extractBundle,
} from "./bundle.js";
import { loadIosHoldoutConfig, loadScenarioManifest } from "./config.js";
import { loadGithubContext, maintainerApprovedConfigChange } from "./github.js";
import { buildRedactCorpus, collectSwiftLeakNeedles } from "./redact.js";
import { formatCliReport, formatPrComment } from "./report.js";
import {
  bootSimulator,
  discoverSimulator,
  installApp,
  runCommand,
  teardownSimulator,
} from "./simulator.js";
import { detectConfigTamper } from "./tamper.js";
import type { IosRunReport, ScenarioOutcome, TamperResult } from "./types.js";
import { readXcresultOutcomes } from "./xcresult.js";

export interface RunIosHoldoutOptions {
  targetDir: string;
  repoDir: string;
  scenariosDir?: string;
  scenariosB64?: string;
  scenariosSubdir?: string;
  baseRef?: string;
  checkTamper?: boolean;
  reportMdPath?: string;
  commentKey?: string;
}

export interface RunIosHoldoutResult {
  report: IosRunReport;
  cliText: string;
  prCommentMd: string;
}

export async function runIosHoldout(opts: RunIosHoldoutOptions): Promise<RunIosHoldoutResult> {
  const targetDir = path.resolve(opts.targetDir);
  const repoDir = path.resolve(opts.repoDir);
  const config = loadIosHoldoutConfig(targetDir);

  let tamper: TamperResult | undefined;
  if (opts.checkTamper) {
    const ghCtx = loadGithubContext();
    const approved = ghCtx
      ? await maintainerApprovedConfigChange(ghCtx)
      : process.env.HOLDOUT_CONFIG_APPROVED === "true";
    tamper = await detectConfigTamper({ repoDir, baseRef: opts.baseRef, approved });
  }

  const bundleB64 =
    opts.scenariosB64 ||
    process.env.HOLDOUT_IOS_SCENARIOS_B64 ||
    process.env.HOLDOUT_SCENARIOS_B64 ||
    "";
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
    if (bundleB64.trim()) {
      await extractBundle(bundleB64, scenariosRoot);
    } else if (opts.scenariosDir) {
      copyDirectoryIsolated(path.resolve(opts.scenariosDir), scenariosRoot);
    } else {
      throw new Error(
        "No iOS holdout scenarios configured (set HOLDOUT_IOS_SCENARIOS_B64 or pass --scenarios)",
      );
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

    // 1. Discover and pre-boot clean iOS Simulator
    const sim = await discoverSimulator(config.simulatorDevice, config.iosVersion);
    simUdid = sim.udid;
    simLabel = sim.name;
    await bootSimulator(sim.udid);

    // 2. Ensure target Xcode project exists (generate via xcodegen if project.yml is used)
    await ensureXcodeProject(targetDir, config.project);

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
    const buildRes = await runCommand("xcodebuild", buildArgs, {
      cwd: targetDir,
      allowFailure: true,
    });
    if (buildRes.code !== 0) {
      throw new Error(`App build failed for scheme "${config.scheme}"`);
    }

    // 4. Locate built .app and install onto Simulator
    const appPath = findBuiltApp(appDerivedData);
    await installApp(sim.udid, appPath);

    // 5. Prepare and run standalone external XCUITest project strictly outside workspace
    const testProjectName = manifest.project || "HoldoutUITests.xcodeproj";
    await ensureXcodeProject(activeScenarioDir, testProjectName);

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
      "CODE_SIGNING_ALLOWED=NO",
    ];

    const testRes = await runCommand("xcodebuild", testArgs, {
      cwd: activeScenarioDir,
      env: {
        ...process.env,
        TEST_RUNNER_HOLDOUT_TARGET_BUNDLE_ID: config.bundleId,
      },
      allowFailure: true,
    });

    outcomes = await readXcresultOutcomes(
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

    const tamperFailed = Boolean(tamper?.flagged && !tamper.approved);
    const passed = !tamperFailed && outcomes.every((o) => o.passed);
    const report: IosRunReport = {
      passed,
      outcomes,
      tamper,
      simulator: simLabel,
    };

    const cliText = formatCliReport(report, corpus);
    const prCommentMd = formatPrComment(report, corpus, opts.commentKey || process.env.HOLDOUT_COMMENT_KEY);

    if (opts.reportMdPath) {
      fs.mkdirSync(path.dirname(path.resolve(opts.reportMdPath)), { recursive: true });
      fs.writeFileSync(opts.reportMdPath, prCommentMd, "utf8");
    }

    return { report, cliText, prCommentMd };
  } finally {
    process.off("SIGINT", emergencyCleanup);
    process.off("SIGTERM", emergencyCleanup);
    await teardownSimulator(simUdid);
    cleanupTempDir(tempDir);
  }
}

async function ensureXcodeProject(dir: string, projectRel?: string): Promise<void> {
  if (!projectRel) return;
  const projectPath = path.resolve(dir, projectRel);
  if (fs.existsSync(projectPath)) return;
  const projectYml = path.join(dir, "project.yml");
  if (!fs.existsSync(projectYml)) {
    throw new Error(`Xcode project not found at ${projectPath} and no project.yml present`);
  }
  await runCommand("xcodegen", ["generate", "--spec", projectYml], { cwd: dir });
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
