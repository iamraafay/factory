import { spawn } from "node:child_process";

const MAX_BUNDLE_BYTES = 5 * 1024 * 1024;

/**
 * Unpack a base64-encoded .tar.gz holdout bundle into an existing private
 * directory. Entries that could escape the destination (absolute paths, "..",
 * links, devices) are rejected before anything is written. Error messages never
 * include bundle contents.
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
