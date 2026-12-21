import type { Executor, Step } from "../types.js";
import { browserExecutor } from "./browser.js";
import { cliExecutor } from "./cli.js";
import { httpExecutor } from "./http.js";

const registry = new Map<string, Executor>();

export function registerExecutor(executor: Executor): void {
  registry.set(executor.type, executor);
}

export function getExecutor(type: string): Executor | undefined {
  return registry.get(type);
}

export function executorTypeForStep(step: Step): string {
  if (step.http) return "http";
  if (step.cli) return "cli";
  if (step.browser) return "browser";
  throw new Error("Step has no executor");
}

export function registerBuiltinExecutors(): void {
  registerExecutor(httpExecutor);
  registerExecutor(cliExecutor);
  registerExecutor(browserExecutor);
}

registerBuiltinExecutors();
