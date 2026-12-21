import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractBundle } from "./bundle.js";
import { sanitizedTargetEnv } from "./env.js";

export interface FetchOptions {
  localPath?: string;
  bundleB64?: string;
  subdir?: string;
  repo?: string;
  token?: string;
  deployKeyPath?: string;
  targetDir: string;
}

export interface FetchedHoldout {
  dir: string;
  cleanup: () => Promise<void>;
}

export async function fetchHoldoutScenarios(opts: FetchOptions): Promise<FetchedHoldout> {
  const targetDir = path.resolve(opts.targetDir);
  const isolated = fs.mkdtempSync(path.join(os.tmpdir(), "holdout-scenarios-"));
  fs.chmodSync(isolated, 0o700);

  const cleanup = async () => {
    await removeDir(isolated);
  };

  try {
    if (opts.localPath) {
      const source = path.resolve(opts.localPath);
      if (!fs.existsSync(source)) {
        throw new Error("Holdout scenario source is not available");
      }
      copyIntoIsolated(source, isolated);
    } else if (opts.bundleB64) {
      await extractBundle(opts.bundleB64, isolated);
    } else if (opts.repo) {
      await clonePrivateRepo({
        repo: opts.repo,
        dest: isolated,
        token: opts.token,
        deployKeyPath: opts.deployKeyPath,
      });
    } else {
      throw new Error("No holdout scenario source configured");
    }

    assertOutsideTarget(isolated, targetDir);
    return { dir: resolveSubdir(isolated, opts.subdir), cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

export function resolveScenarioSource(flags: {
  scenarios?: string;
  scenariosRepo?: string;
  scenariosSubdir?: string;
}): {
  localPath?: string;
  bundleB64?: string;
  subdir?: string;
  repo?: string;
  token?: string;
  deployKeyPath?: string;
} {
  const bundleB64 = process.env.HOLDOUT_SCENARIOS_B64?.trim() || undefined;
  const localPath = flags.scenarios || (bundleB64 ? undefined : process.env.HOLDOUT_SCENARIOS_PATH) || undefined;
  const subdir = flags.scenariosSubdir || process.env.HOLDOUT_SCENARIOS_SUBDIR || undefined;
  const repo = flags.scenariosRepo || process.env.HOLDOUT_REPO || undefined;
  // Never fall back to GITHUB_TOKEN or GH_TOKEN. Agents often hold those.
  const token = process.env.HOLDOUT_READ_TOKEN || undefined;
  const deployKeyPath = process.env.HOLDOUT_DEPLOY_KEY || undefined;
  return { localPath, bundleB64, subdir, repo, token, deployKeyPath };
}

function resolveSubdir(root: string, subdir?: string): string {
  if (!subdir) return root;
  if (!/^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*$/.test(subdir) || subdir.split("/").includes("..")) {
    throw new Error("Holdout scenario subdirectory is invalid");
  }
  const dir = path.join(root, subdir);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error("Holdout scenario source is not available");
  }
  return dir;
}

function copyIntoIsolated(source: string, dest: string): void {
  const stat = fs.statSync(source);
  if (stat.isDirectory()) {
    copyDir(source, dest);
    return;
  }
  fs.copyFileSync(source, path.join(dest, path.basename(source)));
}

function copyDir(source: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(from, to);
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
    }
  }
}

function assertOutsideTarget(holdoutDir: string, targetDir: string): void {
  const resolvedHoldout = fs.realpathSync(holdoutDir);
  const resolvedTarget = fs.realpathSync(targetDir);
  const rel = path.relative(resolvedTarget, resolvedHoldout);
  if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
    throw new Error("Holdout scenarios must stay outside the target checkout");
  }
}

async function clonePrivateRepo(opts: {
  repo: string;
  dest: string;
  token?: string;
  deployKeyPath?: string;
}): Promise<void> {
  const repo = opts.repo.trim();
  const env = sanitizedTargetEnv();
  env.GIT_TERMINAL_PROMPT = "0";
  env.GIT_ASKPASS = "echo";

  const args = ["clone", "--depth", "1", "--quiet"];
  let cloneUrl = repo;

  if (opts.deployKeyPath) {
    env.GIT_SSH_COMMAND = `ssh -i ${shellEscape(opts.deployKeyPath)} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new`;
  } else if (opts.token && /^https:\/\//i.test(repo)) {
    cloneUrl = injectHttpsToken(repo, opts.token);
  }

  args.push(cloneUrl, opts.dest);

  await runGit(args, env);
}

function injectHttpsToken(repo: string, token: string): string {
  const url = new URL(repo);
  url.username = "x-access-token";
  url.password = token;
  return url.toString();
}

function shellEscape(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function runGit(args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", () => {
      reject(new Error("Failed to fetch holdout scenarios"));
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        // Never include clone URLs or tokens from git stderr.
        reject(new Error("Failed to fetch holdout scenarios"));
        void stderr;
      }
    });
  });
}

async function removeDir(dir: string): Promise<void> {
  await fs.promises.rm(dir, { recursive: true, force: true });
}
