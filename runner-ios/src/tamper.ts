import { spawn } from "node:child_process";
import path from "node:path";
import type { TamperResult } from "./types.js";

const PROTECTED_BASENAMES = new Set(["holdout.config.yml", "holdout.config.yaml"]);

export async function detectConfigTamper(opts: {
  repoDir: string;
  baseRef?: string;
  approved?: boolean;
}): Promise<TamperResult> {
  const approved = Boolean(opts.approved || process.env.HOLDOUT_CONFIG_APPROVED === "true");
  const repoDir = path.resolve(opts.repoDir);
  const baseRef = opts.baseRef || process.env.HOLDOUT_BASE_REF || process.env.GITHUB_BASE_REF;

  if (!baseRef) {
    return { flagged: false, approved, files: [] };
  }

  const baseExists = await gitOk(repoDir, ["rev-parse", "--verify", baseRef]);
  if (!baseExists) {
    const remoteBase = `origin/${baseRef.replace(/^origin\//, "")}`;
    const remoteExists = await gitOk(repoDir, ["rev-parse", "--verify", remoteBase]);
    if (!remoteExists) {
      return { flagged: false, approved, files: [] };
    }
    return detectAgainst(repoDir, remoteBase, approved);
  }
  return detectAgainst(repoDir, baseRef, approved);
}

async function detectAgainst(repoDir: string, baseRef: string, approved: boolean): Promise<TamperResult> {
  const changed = await gitLines(repoDir, ["diff", "--name-only", `${baseRef}...HEAD`]);
  const unstaged = await gitLines(repoDir, ["diff", "--name-only", baseRef]);
  const files = [...new Set([...changed, ...unstaged])].filter(isProtectedIosPath);

  if (files.length === 0) {
    return { flagged: false, approved, files: [] };
  }

  // Only flag protected files that already existed on baseRef (first introduction is allowed).
  const baseFiles = new Set(await gitLines(repoDir, ["ls-tree", "-r", "--name-only", baseRef]));
  const modifiedExisting = files.filter((file) => baseFiles.has(file));
  if (modifiedExisting.length === 0) {
    return { flagged: false, approved, files: [] };
  }

  if (approved) {
    return { flagged: true, approved: true, files: modifiedExisting, reason: "config change approved" };
  }
  return {
    flagged: true,
    approved: false,
    files: modifiedExisting,
    reason: "iOS holdout config or workflow changed without maintainer approval",
  };
}

export function isProtectedIosPath(file: string): boolean {
  const normalized = file.replace(/\\/g, "/");
  const base = path.posix.basename(normalized);
  if (PROTECTED_BASENAMES.has(base)) return true;
  if (normalized === ".github/workflows/holdout-verify-ios.yml") return true;
  if (normalized.startsWith(".github/workflows/")) return true;
  return false;
}

function gitOk(cwd: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("git", args, { cwd, stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

function gitLines(cwd: string, args: string[]): Promise<string[]> {
  return new Promise((resolve) => {
    const child = spawn("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.on("error", () => resolve([]));
    child.on("close", () => {
      resolve(
        stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      );
    });
  });
}
