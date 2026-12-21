import { spawn } from "node:child_process";
import path from "node:path";
import { sanitizedTargetEnv } from "../env.js";
import { interpolateString, interpolateValue } from "../interpolate.js";
import { getJsonPath, stringifyExtracted } from "../jsonpath.js";
import type { CliResult, Executor, ExecutorContext, Step } from "../types.js";

export const cliExecutor: Executor = {
  type: "cli",
  async run(step: Step, ctx: ExecutorContext): Promise<CliResult> {
    if (!step.cli) {
      throw new Error("CLI executor received a non-CLI step");
    }
    const spec = interpolateValue(step.cli, ctx.vars);
    const cmd = interpolateString(spec.cmd, ctx.vars);
    const cwd = spec.cwd ? path.resolve(ctx.targetDir, spec.cwd) : ctx.targetDir;
    const timeoutMs = spec.timeout_ms ?? ctx.timeoutMs;
    const env = sanitizedTargetEnv({ ...(ctx.targetEnv ?? {}), ...(spec.env ?? {}) });

    const result = await runCommand(cmd, cwd, env, timeoutMs);

    if (spec.extract) {
      for (const [name, expr] of Object.entries(spec.extract)) {
        ctx.vars[name] = stringifyExtracted(extractCli(result, expr));
      }
    }
    return result;
  },
};

function extractCli(result: CliResult, expr: string): unknown {
  if (expr === "stdout") return result.stdout.trim();
  if (expr === "stderr") return result.stderr.trim();
  if (expr === "exit_code" || expr === "exitCode") return result.exitCode;
  if (expr.startsWith("stdout.")) {
    try {
      return getJsonPath(JSON.parse(result.stdout), expr.slice(7));
    } catch {
      return "";
    }
  }
  const match = result.stdout.match(new RegExp(expr));
  if (match) {
    return match[1] ?? match[0];
  }
  return "";
}

function runCommand(
  cmd: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
): Promise<CliResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, {
      cwd,
      env,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        kind: "cli",
        exitCode: 1,
        stdout,
        stderr: stderr || err.message,
      });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        kind: "cli",
        exitCode: code ?? 1,
        stdout,
        stderr,
      });
    });
  });
}
