import { interpolateString, interpolateValue } from "./interpolate.js";
import { deepEqual, getJsonPath, jsonContains } from "./jsonpath.js";
import type { Expectation, StepResult } from "./types.js";

export function evaluateExpectation(
  raw: Expectation,
  results: StepResult[],
  stepIndexByName: Map<string, number>,
  vars: Record<string, string>,
): boolean {
  const exp = interpolateValue(raw, vars);
  const result = resolveResult(exp, results, stepIndexByName);
  if (!result) return false;

  if (exp.status !== undefined) {
    if (result.kind !== "http" || result.status !== Number(exp.status)) return false;
  }
  if (exp.json_path !== undefined) {
    if (result.kind !== "http") return false;
    const actual = getJsonPath(result.json, interpolateString(String(exp.json_path), vars));
    if (exp.equals !== undefined && !deepEqual(actual, exp.equals)) return false;
    if (exp.contains !== undefined && !containsValue(actual, exp.contains)) return false;
    if (exp.equals === undefined && exp.contains === undefined && actual === undefined) return false;
  } else if (exp.equals !== undefined && result.kind === "http" && exp.json_path === undefined && exp.status === undefined) {
    if (!deepEqual(result.json, exp.equals)) return false;
  }
  if (exp.body_contains !== undefined) {
    if (result.kind !== "http" || !result.bodyText.includes(String(exp.body_contains))) return false;
  }
  if (exp.exit_code !== undefined) {
    if (result.kind !== "cli" || result.exitCode !== Number(exp.exit_code)) return false;
  }
  if (exp.stdout_contains !== undefined) {
    if (result.kind !== "cli" || !result.stdout.includes(String(exp.stdout_contains))) return false;
  }
  if (exp.stdout_equals !== undefined) {
    if (result.kind !== "cli" || result.stdout.trim() !== String(exp.stdout_equals).trim()) return false;
  }
  if (exp.stderr_contains !== undefined) {
    if (result.kind !== "cli" || !result.stderr.includes(String(exp.stderr_contains))) return false;
  }
  if (exp.dom_text !== undefined) {
    if (result.kind !== "browser" || !(result.text || "").includes(String(exp.dom_text))) return false;
  }
  if (exp.url_contains !== undefined) {
    if (result.kind !== "browser" || !(result.url || "").includes(String(exp.url_contains))) return false;
  }
  if (exp.visible !== undefined) {
    if (result.kind !== "browser" || Boolean(result.visible) !== Boolean(exp.visible)) return false;
  }
  if (exp.screenshot) {
    if (result.kind !== "browser" || !result.screenshot) return false;
  }
  return true;
}

function resolveResult(
  exp: Expectation,
  results: StepResult[],
  stepIndexByName: Map<string, number>,
): StepResult | undefined {
  if (exp.step === undefined) {
    return results[results.length - 1];
  }
  if (typeof exp.step === "number") {
    return results[exp.step];
  }
  const asNumber = Number(exp.step);
  if (Number.isInteger(asNumber) && String(asNumber) === String(exp.step)) {
    return results[asNumber];
  }
  const idx = stepIndexByName.get(String(exp.step));
  if (idx === undefined) return undefined;
  return results[idx];
}

function containsValue(actual: unknown, expected: unknown): boolean {
  if (typeof actual === "string") {
    return actual.includes(String(expected));
  }
  return jsonContains(actual, expected);
}
