import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MAX_BUNDLE_BYTES = 5 * 1024 * 1024;

/**
 * Create a private 0700 temp directory strictly outside the repository workspace.
 */
export function createIsolatedTempDir(workspaceDir: string, prefix = "holdout-ios-"): string {
  const realWorkspace = fs.existsSync(workspaceDir)
    ? fs.realpathSync(workspaceDir)
    : path.resolve(workspaceDir);

  const candidates = [os.tmpdir(), "/tmp"];
  for (const root of candidates) {
    if (!fs.existsSync(root)) continue;
    const realRoot = fs.realpathSync(root);
    if (isInsideWorkspace(realRoot, realWorkspace)) continue;

    const dir = fs.mkdtempSync(path.join(realRoot, prefix));
    fs.chmodSync(dir, 0o700);
    const realDir = fs.realpathSync(dir);
    if (isInsideWorkspace(realDir, realWorkspace)) {
      fs.rmSync(realDir, { recursive: true, force: true });
      continue;
    }
    return realDir;
  }
  throw new Error("Could not allocate an isolated temp directory outside the workspace");
}

export function isInsideWorkspace(candidatePath: string, workspacePath: string): boolean {
  const rel = path.relative(workspacePath, candidatePath);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function cleanupTempDir(dir: string | null | undefined): void {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup; never throw from teardown.
  }
}

/**
 * Unpack a base64-encoded .tar.gz holdout bundle into an existing private
 * directory. Rejects invalid base64, oversized archives, path traversal,
 * absolute paths, and links/devices before anything is written.
 */
export async function extractBundle(bundleB64: string, dest: string): Promise<void> {
  const cleaned = bundleB64.replace(/\s+/g, "");
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new Error("Holdout scenario bundle is not valid base64");
  }
  const archive = Buffer.from(cleaned, "base64");
  if (archive.length === 0 || archive.length > MAX_BUNDLE_BYTES) {
    throw new Error("Holdout scenario bundle has an unsupported size");
  }

  const listing = await runTar(["-tzvf", "-"], archive);
  for (const line of listing.split(/\r?\n/).filter(Boolean)) {
    const type = line[0];
    if (type !== "-" && type !== "d") {
      throw new Error("Holdout scenario bundle contains an unsupported entry type");
    }
  }
  const names = await runTar(["-tzf", "-"], archive);
  for (const name of names.split(/\r?\n/).filter(Boolean)) {
    if (isUnsafeEntry(name)) {
      throw new Error("Holdout scenario bundle contains an unsafe path");
    }
  }

  await runTar(["-xzf", "-", "-C", dest, "--no-same-owner", "--no-same-permissions"], archive);
}

export function isUnsafeEntry(name: string): boolean {
  const normalized = name.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) return true;
  return normalized.split("/").some((segment) => segment === "..");
}

/**
 * Copy a local directory (for public demo fallback fixtures) into an isolated
 * temp directory outside the workspace.
 */
export function copyDirectoryIsolated(srcDir: string, destDir: string): void {
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Scenario directory not found: ${srcDir}`);
  }
  fs.cpSync(srcDir, destDir, { recursive: true, dereference: false });
}

function runTar(args: string[], input: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("tar", args, { stdio: ["pipe", "pipe", "ignore"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.on("error", () => reject(new Error("Failed to unpack holdout scenario bundle")));
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error("Failed to unpack holdout scenario bundle"));
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
  });
}
