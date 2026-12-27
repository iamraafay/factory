import path from "node:path";
import { expandHome, isLocalMode } from "./local.js";
import type { RunIosHoldoutOptions } from "./run.js";

export const BOOLEAN_FLAGS = new Set([
  "local",
  "no-comment",
  "keep-simulator",
  "check-tamper",
  "help",
  "changed-only",
  "no-full",
  "full",
  "release-check",
]);

export interface ParsedArgs {
  command?: string;
  flags: Record<string, string>;
}

/** Parses `--key value`, `--key=value`, and bare boolean flags. */
export function parseArgs(argv: string[]): ParsedArgs {
  const [command, ...rest] = argv;
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith("--")) continue;
    const eq = arg.indexOf("=");
    if (eq > 2) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = "true";
      continue;
    }
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = "true";
    } else {
      flags[key] = next;
      i++;
    }
  }
  return { command, flags };
}

export interface ResolvedRun {
  local: boolean;
  noComment: boolean;
  options: RunIosHoldoutOptions;
}

/**
 * Turns CLI flags plus environment into runner options. In local mode relative
 * paths resolve against the directory the user launched from (npm exposes it as
 * INIT_CWD), so `npm run local --prefix <runner>` still targets the caller's repo.
 */
export function resolveRunOptions(
  flags: Record<string, string>,
  env: NodeJS.ProcessEnv,
  cwd: string,
): ResolvedRun {
  const local = isLocalMode(env, flags["local"] === "true");
  const baseCwd = local ? env.INIT_CWD || cwd : cwd;
  const resolvePath = (p: string) => path.resolve(baseCwd, expandHome(p, env.HOME));
  const optional = (key: string) => (flags[key] && flags[key] !== "true" ? flags[key] : undefined);

  const explicitSources = ["scenarios-dir", "bundle-file", "bundle-b64"].filter((k) => flags[k]);
  if (explicitSources.length > 1) {
    throw new Error(
      `Choose one scenario source, got: ${explicitSources.map((k) => "--" + k).join(", ")}`,
    );
  }
  for (const key of ["scenarios-dir", "bundle-file", "bundle-b64", "config", "workspace", "report-out", "device", "os", "base-ref", "base"]) {
    if (flags[key] === "true") {
      throw new Error(`--${key} requires a value`);
    }
  }

  if (flags["no-full"] === "true") {
    if (flags["changed-only"] !== "true") throw new Error("--no-full only works with --changed-only");
    if (flags["full"] === "true") throw new Error("Choose --full or --no-full, not both");
  }

  const configFile = optional("config") ? resolvePath(flags["config"]) : undefined;
  const repoFlag = optional("workspace") ?? optional("repo");
  const targetFlag = optional("target");
  const targetDir = targetFlag
    ? resolvePath(targetFlag)
    : configFile
      ? path.dirname(configFile)
      : resolvePath(".");

  const scenariosFallback = optional("scenarios") ?? (env.HOLDOUT_SCENARIOS_PATH || undefined);

  return {
    local,
    noComment: flags["no-comment"] === "true",
    options: {
      local,
      targetDir,
      configPath: configFile,
      repoDir: repoFlag ? resolvePath(repoFlag) : baseCwd,
      scenariosLocalDir: optional("scenarios-dir") ? resolvePath(flags["scenarios-dir"]) : undefined,
      bundleFile: optional("bundle-file") ? resolvePath(flags["bundle-file"]) : undefined,
      scenariosB64: optional("bundle-b64") ?? optional("scenarios-b64"),
      scenariosDir: scenariosFallback ? resolvePath(scenariosFallback) : undefined,
      scenariosSubdir: optional("scenarios-subdir"),
      baseRef: optional("base"),
      checkTamper: flags["check-tamper"] === "true",
      reportMdPath: optional("report-md"),
      reportOutPath: optional("report-out") ? resolvePath(flags["report-out"]) : undefined,
      commentKey: optional("comment-key"),
      device: optional("device"),
      os: optional("os"),
      keepSimulator: flags["keep-simulator"] === "true",
      changedOnly: flags["changed-only"] === "true",
      full: flags["full"] === "true",
      noFull: flags["no-full"] === "true",
      selectionBaseRef: optional("base-ref") ?? "main",
      releaseCheck: flags["release-check"] === "true",
    },
  };
}
