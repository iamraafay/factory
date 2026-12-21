import { spawn } from "node:child_process";
import type { IosScenarioManifest, ScenarioOutcome } from "./types.js";
import { redactText, type RedactCorpus } from "./redact.js";

export interface RawTestCaseResult {
  testName: string;
  passed: boolean;
  rawMessage?: string;
}

interface XcresultTestNode {
  nodeType?: string;
  name?: string;
  result?: string;
  children?: XcresultTestNode[];
}

interface XcresultTestsPayload {
  testNodes?: XcresultTestNode[];
}

/**
 * Parse modern Xcode 16+ `xcrun xcresulttool get test-results tests --path ...` JSON output.
 */
export function parseXcresultJson(jsonText: string): RawTestCaseResult[] {
  const parsed = JSON.parse(jsonText) as XcresultTestsPayload;
  const results: RawTestCaseResult[] = [];

  const visit = (node: XcresultTestNode) => {
    if (node.nodeType === "Test Case" && typeof node.name === "string") {
      const cleanName = normalizeTestName(node.name);
      const passed = (node.result || "").toLowerCase() === "passed";
      const failureChild = (node.children || []).find(
        (child) => child.nodeType === "Failure Message" && typeof child.name === "string",
      );
      results.push({
        testName: cleanName,
        passed,
        rawMessage: failureChild?.name,
      });
      return;
    }
    for (const child of node.children || []) {
      visit(child);
    }
  };

  for (const root of parsed.testNodes || []) {
    visit(root);
  }
  return results;
}

/**
 * Fallback parser for `xcodebuild test` stdout lines such as:
 *   Test Case '-[HoldoutUITests.HoldoutUITests testAddTaskAppearsInList]' passed (3.123 seconds).
 */
export function parseXcodebuildOutput(output: string): RawTestCaseResult[] {
  const results: RawTestCaseResult[] = [];
  const seen = new Set<string>();
  const regex = /Test Case '-\[[^\]]+\s+([A-Za-z0-9_]+)\]'\s+(passed|failed)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(output)) !== null) {
    const testName = normalizeTestName(match[1]);
    if (seen.has(testName)) continue;
    seen.add(testName);
    results.push({
      testName,
      passed: match[2].toLowerCase() === "passed",
    });
  }
  return results;
}

export function normalizeTestName(raw: string): string {
  return raw.replace(/\(\)$/, "").trim();
}

/**
 * Map raw XCUITest outcomes to public, redacted ScenarioOutcomes.
 * Never exposes Swift source, assertions, file paths, or line numbers.
 */
export function mapOutcomesWithManifest(
  rawCases: RawTestCaseResult[],
  manifest: IosScenarioManifest,
  corpus: RedactCorpus,
): ScenarioOutcome[] {
  return rawCases.map((item) => {
    const entry = manifest.scenarios[item.testName];
    const name = redactText(entry?.name || humanizeTestName(item.testName), corpus);
    if (item.passed) {
      return { name, passed: true, observable: "" };
    }
    const observable = redactText(
      entry?.observable_failure || "scenario failed an observable UI check",
      corpus,
    );
    return { name, passed: false, observable };
  });
}

export async function readXcresultOutcomes(
  xcresultPath: string,
  xcodebuildOutput: string,
  manifest: IosScenarioManifest,
  corpus: RedactCorpus,
): Promise<ScenarioOutcome[]> {
  try {
    const json = await runXcresulttool(["get", "test-results", "tests", "--path", xcresultPath]);
    const raw = parseXcresultJson(json);
    if (raw.length > 0) {
      return mapOutcomesWithManifest(raw, manifest, corpus);
    }
  } catch {
    // Fall back to xcodebuild stdout parser if xcresulttool schema differs.
  }
  const fallbackRaw = parseXcodebuildOutput(xcodebuildOutput);
  return mapOutcomesWithManifest(fallbackRaw, manifest, corpus);
}

function humanizeTestName(testName: string): string {
  return testName
    .replace(/^test/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase();
}

function runXcresulttool(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("xcrun", ["xcresulttool", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`xcresulttool exited with code ${code}`));
    });
  });
}
