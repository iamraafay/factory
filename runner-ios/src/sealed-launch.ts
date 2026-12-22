import fs from "node:fs";
import path from "node:path";
import { listSwiftFiles } from "./scenario-filter.js";
import type { SealedLaunchState } from "./types.js";

/** Prefix reserved for sealed launch state arguments. */
export const SEALED_STATE_PREFIX = "--holdout-state";

export interface SealedValidationResult {
  ok: boolean;
  /** Number of undeclared sealed arguments found (count only; never names or sources). */
  undeclaredCount: number;
}

const STRING_LITERAL = /"((?:[^"\\\n]|\\.)*)"/g;

function launchArgumentStrings(text: string): string[] {
  const found: string[] = [];
  const lines = text.split(/\r?\n/);
  // Collect string literals on lines that mention launchArguments, plus any
  // continuation lines of a multi-line launchArguments array literal.
  let inArray = false;
  for (const line of lines) {
    const mentions = /launchArguments/.test(line);
    if (mentions && /\[/.test(line) && !/\]/.test(line.slice(line.indexOf("[")))) inArray = true;
    if (mentions || inArray) {
      for (const m of line.matchAll(STRING_LITERAL)) found.push(m[1]);
    }
    if (inArray && /\]/.test(line) && !mentions) inArray = false;
    if (inArray && mentions && /\]/.test(line.slice(line.indexOf("[")))) inArray = false;
  }
  return found;
}

/**
 * Reject hidden scenarios that pass sealed launch arguments not declared in
 * sealedLaunchStates. Any `--holdout-state...` argument must be declared; when
 * states are declared, every other argument passed through launchArguments must be
 * declared too. Fails closed.
 */
export function validateSealedLaunchArguments(
  scenarioDir: string,
  states: Record<string, SealedLaunchState> | undefined,
): SealedValidationResult {
  const declared = new Set(Object.values(states ?? {}).map((s) => s.argument));
  const declaredFlags = new Set([...declared].map((a) => a.split("=")[0]));
  const enforceAll = Boolean(states && Object.keys(states).length > 0);
  let undeclared = 0;

  for (const file of listSwiftFiles(scenarioDir)) {
    const text = fs.readFileSync(file, "utf8");
    for (const arg of launchArgumentStrings(text)) {
      if (declared.has(arg)) continue;
      if (!arg.startsWith("--") && !(enforceAll && arg.startsWith("-"))) continue;
      const isSealed = arg === SEALED_STATE_PREFIX || arg.startsWith(SEALED_STATE_PREFIX + "=") || arg.startsWith(SEALED_STATE_PREFIX + " ");
      if (isSealed || enforceAll || declaredFlags.has(arg.split("=")[0])) undeclared++;
    }
    // Separate flag/value form: launchArguments = ["--holdout-state", "game-over"]
    if (/launchArguments[\s\S]{0,400}?"--holdout-state"/.test(text)) {
      const pairForm = [...declared].some((d) => d.startsWith(SEALED_STATE_PREFIX));
      if (!pairForm) undeclared++;
    }
  }
  return { ok: undeclared === 0, undeclaredCount: undeclared };
}

export function scenarioSwiftFiles(dir: string): string[] {
  return listSwiftFiles(path.resolve(dir));
}
