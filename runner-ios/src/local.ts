import fs from "node:fs";
import path from "node:path";
import { runCommand } from "./simulator.js";

export type ExecFn = (
  cmd: string,
  args: string[],
) => Promise<{ code: number; stdout: string; stderr: string }>;

export interface PreflightDeps {
  platform?: string;
  exec?: ExecFn;
}

/**
 * Local mode is the default whenever we are not inside GitHub Actions, or when
 * --local is passed explicitly.
 */
export function isLocalMode(env: NodeJS.ProcessEnv, localFlag = false): boolean {
  return localFlag || env.GITHUB_ACTIONS !== "true";
}

/**
 * Verify this machine can run the iOS Simulator gate: macOS, Xcode command line
 * tools, and simctl. Throws one actionable error message per missing piece.
 */
export async function preflightLocalMacOS(deps: PreflightDeps = {}): Promise<void> {
  const platform = deps.platform ?? process.platform;
  if (platform !== "darwin") {
    throw new Error(
      `Local iOS holdout runs need macOS with Xcode (detected "${platform}"). ` +
        "Run this on a Mac, or let the GitHub Actions workflow (macos-latest) run it for you.",
    );
  }
  const exec: ExecFn = deps.exec ?? ((cmd, args) => runCommand(cmd, args, { allowFailure: true }));

  const xcodebuild = await exec("xcodebuild", ["-version"]);
  if (xcodebuild.code !== 0) {
    throw new Error(
      "xcodebuild was not found. Install Xcode from the App Store, then run: " +
        "xcode-select --install && sudo xcode-select -s /Applications/Xcode.app/Contents/Developer",
    );
  }
  const simctl = await exec("xcrun", ["--find", "simctl"]);
  if (simctl.code !== 0) {
    throw new Error(
      "xcrun simctl is unavailable. Open Xcode once to finish installing components, " +
        "and make sure the active developer directory is a full Xcode install " +
        "(sudo xcode-select -s /Applications/Xcode.app/Contents/Developer).",
    );
  }
}

export function expandHome(p: string, home = process.env.HOME): string {
  if (home && (p === "~" || p.startsWith("~/"))) {
    return path.join(home, p.slice(1));
  }
  return p;
}

export type ScenarioSource =
  | { kind: "local-dir"; dir: string }
  | { kind: "bundle"; b64: string; origin: "file" | "flag" | "env" }
  | { kind: "fallback-dir"; dir: string }
  | { kind: "none" };

export interface ScenarioSourceInput {
  scenariosLocalDir?: string;
  bundleFile?: string;
  scenariosB64?: string;
  scenariosDir?: string;
}

/**
 * Precedence: --scenarios-dir, --bundle-file, --bundle-b64/--scenarios-b64,
 * HOLDOUT_IOS_SCENARIOS_B64 / HOLDOUT_SCENARIOS_B64, then the --scenarios
 * fallback directory.
 */
export function resolveScenarioSource(
  input: ScenarioSourceInput,
  env: NodeJS.ProcessEnv,
): ScenarioSource {
  if (input.scenariosLocalDir) {
    return { kind: "local-dir", dir: path.resolve(input.scenariosLocalDir) };
  }
  if (input.bundleFile) {
    return { kind: "bundle", b64: readBundleFile(input.bundleFile), origin: "file" };
  }
  if (input.scenariosB64?.trim()) {
    return { kind: "bundle", b64: input.scenariosB64, origin: "flag" };
  }
  const fromEnv = env.HOLDOUT_IOS_SCENARIOS_B64 || env.HOLDOUT_SCENARIOS_B64 || "";
  if (fromEnv.trim()) {
    return { kind: "bundle", b64: fromEnv, origin: "env" };
  }
  if (input.scenariosDir) {
    return { kind: "fallback-dir", dir: path.resolve(input.scenariosDir) };
  }
  return { kind: "none" };
}

/**
 * Read a bundle file holding base64 text. A raw gzip archive is also accepted
 * and encoded, so `tar -czf` output works without an extra base64 step.
 */
export function readBundleFile(file: string): string {
  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`Bundle file not found: ${resolved}`);
  }
  const raw = fs.readFileSync(resolved);
  if (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b) {
    return raw.toString("base64");
  }
  const text = raw.toString("utf8").replace(/\s+/g, "");
  if (!text) {
    throw new Error(`Bundle file is empty: ${resolved}`);
  }
  return text;
}

export const NO_SCENARIOS_MESSAGE =
  "No iOS holdout scenarios configured. Pass one of --scenarios-dir <folder>, --bundle-file <file>, " +
  "--bundle-b64 <base64>, set HOLDOUT_IOS_SCENARIOS_B64, or pass --scenarios <folder> for the public demo fixture.";

export function decideComment(input: {
  local: boolean;
  noComment: boolean;
  hasPullRequestContext: boolean;
}): { post: boolean; reason?: string } {
  if (input.noComment) return { post: false, reason: "--no-comment was passed" };
  if (input.local) return { post: false, reason: "local mode never posts to GitHub" };
  if (!input.hasPullRequestContext) return { post: false, reason: "no pull request context" };
  return { post: true };
}
