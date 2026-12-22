import fs from "node:fs";
import path from "node:path";
import type { IosScenarioManifest } from "./types.js";

export interface ScenarioLocation {
  key: string;
  testClass: string;
}

function listSwiftFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSwiftFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".swift")) out.push(full);
  }
  return out;
}

/**
 * Map XCTest method names to the class that declares them by scanning the hidden
 * Swift sources inside the isolated temp directory. Nothing from this scan is reported.
 */
export function locateScenarioClasses(scenarioDir: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const file of listSwiftFiles(scenarioDir)) {
    const text = fs.readFileSync(file, "utf8");
    let currentClass: string | null = null;
    for (const line of text.split(/\r?\n/)) {
      const cls = line.match(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/);
      if (cls) currentClass = cls[1];
      const fn = line.match(/\bfunc\s+(test[A-Za-z0-9_]*)\s*\(/);
      if (fn && currentClass && !map.has(fn[1])) map.set(fn[1], currentClass);
    }
  }
  return map;
}

/**
 * Build `-only-testing` identifiers (`TestTarget/TestClass/testMethod`) for the
 * selected scenario keys. Returns null when any selected scenario cannot be located,
 * so the caller falls back to the full suite instead of silently running fewer tests.
 */
export function buildOnlyTestingArgs(
  selected: string[],
  manifest: IosScenarioManifest,
  scenarioDir: string,
): string[] | null {
  if (selected.length === 0) return null;
  const target = manifest.testTarget || manifest.scheme || "HoldoutUITests";
  const classes = locateScenarioClasses(scenarioDir);
  const ids: string[] = [];
  for (const key of selected) {
    const cls = manifest.scenarios[key]?.class || classes.get(key);
    if (!cls) return null;
    ids.push(`-only-testing:${target}/${cls}/${key}`);
  }
  return ids;
}

export { listSwiftFiles };
