import { spawn } from "node:child_process";
import path from "node:path";
import type { FeatureMap, IosScenarioManifest } from "./types.js";

/** Generic fallback reasons; never include file contents, hidden scenario names, or manifest data. */
export const FALLBACK_REASONS = {
  fullFlag: "--full was requested",
  noFeatureMap: "no feature map",
  baseRef: "base ref unavailable",
  diff: "diff unavailable",
  protected: "shared or protected change",
  shared: "shared or protected change",
  unmapped: "unmapped change",
  noTags: "manifest has no tags",
  zeroScenarios: "no matching scenarios",
  untargetable: "selected scenarios cannot be targeted",
} as const;

export type FallbackReason = (typeof FALLBACK_REASONS)[keyof typeof FALLBACK_REASONS];

/**
 * Paths that always force a full run: holdout config, project/build config, and the runner itself.
 */
export const PROTECTED_GLOBS = [
  "**/holdout.config.yml",
  "**/holdout.config.yaml",
  "**/*.xcodeproj/**",
  "**/*.xcworkspace/**",
  "**/project.yml",
  "**/Package.swift",
  "**/Package.resolved",
  "**/*.entitlements",
  "**/*.xcconfig",
  "runner-ios/**",
  "**/runner-ios/**",
];

/** Convert a glob to an anchored RegExp. Supports **, *, ?, and {a,b}. */
export function globToRegExp(glob: string): RegExp {
  let pattern = glob.trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (pattern.endsWith("/")) pattern += "**";
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        const followedBySlash = pattern[i + 2] === "/";
        if (followedBySlash) {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else {
        re += "[^/]*";
      }
    } else if (c === "?") {
      re += "[^/]";
    } else if (c === "{") {
      const end = pattern.indexOf("}", i);
      if (end === -1) {
        re += "\\{";
      } else {
        const options = pattern
          .slice(i + 1, end)
          .split(",")
          .map((o) => o.replace(/[.+^${}()|[\]\\]/g, "\\$&"));
        re += "(?:" + options.join("|") + ")";
        i = end;
      }
    } else if (c === "/") {
      re += "/";
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp("^" + re + "$");
}

export function normalizeRepoPath(file: string): string {
  return file.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

/**
 * Match a repo-relative path against a glob. Globs are relative to the target
 * directory; when the target lives in a subfolder of the repo, the path relative
 * to the target is tried as well. A pattern without "/" also matches basenames.
 */
export function matchesGlob(file: string, glob: string, targetPrefix = ""): boolean {
  const re = globToRegExp(glob);
  const normalized = normalizeRepoPath(file);
  const candidates = [normalized];
  const prefix = normalizeRepoPath(targetPrefix).replace(/\/$/, "");
  if (prefix && normalized.startsWith(prefix + "/")) {
    candidates.push(normalized.slice(prefix.length + 1));
  }
  const bare = !glob.includes("/");
  for (const candidate of candidates) {
    if (re.test(candidate)) return true;
    if (bare && re.test(path.posix.basename(candidate))) return true;
    // Directory entries such as "MyApp" or "MyApp/" cover everything below.
    if (!/[*?{]/.test(glob) && candidate.startsWith(glob.replace(/\/$/, "") + "/")) return true;
  }
  return false;
}

export function isProtectedPath(file: string, targetPrefix = ""): boolean {
  return PROTECTED_GLOBS.some((glob) => matchesGlob(file, glob, targetPrefix));
}

export interface ChangedFilesResult {
  ok: boolean;
  files: string[];
  error?: "base-ref" | "diff";
}

interface GitResult {
  code: number;
  stdout: string;
}

function git(cwd: string, args: string[]): Promise<GitResult> {
  return new Promise((resolve) => {
    const child = spawn("git", ["-c", "core.quotepath=off", ...args], { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", () => undefined);
    child.on("error", () => resolve({ code: 1, stdout: "" }));
    child.on("close", (code) => resolve({ code: code ?? 1, stdout }));
  });
}

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Resolve a base ref the same way the tamper check does: the ref itself, then origin/<ref>. */
export async function resolveBaseRef(repoDir: string, baseRef: string): Promise<string | null> {
  const direct = await git(repoDir, ["rev-parse", "--verify", "--quiet", `${baseRef}^{commit}`]);
  if (direct.code === 0) return baseRef;
  if (!baseRef.startsWith("origin/")) {
    const remote = `origin/${baseRef}`;
    const remoteOk = await git(repoDir, ["rev-parse", "--verify", "--quiet", `${remote}^{commit}`]);
    if (remoteOk.code === 0) return remote;
  }
  return null;
}

/**
 * Changed files between the base ref and the working tree: committed changes on
 * this branch since the merge base, plus staged, unstaged, and untracked files.
 */
export async function listChangedFiles(repoDir: string, baseRef: string): Promise<ChangedFilesResult> {
  const dir = path.resolve(repoDir);
  const inside = await git(dir, ["rev-parse", "--is-inside-work-tree"]);
  if (inside.code !== 0) return { ok: false, files: [], error: "diff" };
  const resolved = await resolveBaseRef(dir, baseRef);
  if (!resolved) return { ok: false, files: [], error: "base-ref" };

  const mergeBase = await git(dir, ["merge-base", resolved, "HEAD"]);
  const committedBase = mergeBase.code === 0 ? mergeBase.stdout.trim() : resolved;
  const committed = await git(dir, ["diff", "--name-only", "--no-renames", committedBase, "HEAD"]);
  const working = await git(dir, ["diff", "--name-only", "--no-renames", "HEAD"]);
  const untracked = await git(dir, ["ls-files", "--others", "--exclude-standard"]);
  if (committed.code !== 0 || working.code !== 0 || untracked.code !== 0) {
    return { ok: false, files: [], error: "diff" };
  }
  const files = [...new Set([...lines(committed.stdout), ...lines(working.stdout), ...lines(untracked.stdout)])];
  return { ok: true, files };
}

export type FileClass =
  | { kind: "protected" }
  | { kind: "shared" }
  | { kind: "features"; features: string[] }
  | { kind: "unmapped" };

export function classifyChangedFile(file: string, featureMap: FeatureMap, targetPrefix = ""): FileClass {
  if (isProtectedPath(file, targetPrefix)) return { kind: "protected" };
  if (featureMap.shared.some((glob) => matchesGlob(file, glob, targetPrefix))) return { kind: "shared" };
  const features = Object.entries(featureMap.features)
    .filter(([, entry]) => entry.paths.some((glob) => matchesGlob(file, glob, targetPrefix)))
    .map(([name]) => name);
  return features.length > 0 ? { kind: "features", features } : { kind: "unmapped" };
}

export interface ChangeSelection {
  full: boolean;
  reason?: FallbackReason;
  buckets: string[];
  labels: string[];
}

/** Decide which feature buckets a set of changed files selects, or whether to fall back to full. */
export function selectFeaturesForChanges(
  files: string[],
  featureMap: FeatureMap | undefined,
  targetPrefix = "",
): ChangeSelection {
  if (!featureMap) return { full: true, reason: FALLBACK_REASONS.noFeatureMap, buckets: [], labels: [] };
  const buckets = new Set<string>();
  for (const file of files) {
    const cls = classifyChangedFile(file, featureMap, targetPrefix);
    if (cls.kind === "protected") return { full: true, reason: FALLBACK_REASONS.protected, buckets: [], labels: [] };
    if (cls.kind === "shared") return { full: true, reason: FALLBACK_REASONS.shared, buckets: [], labels: [] };
    if (cls.kind === "unmapped") return { full: true, reason: FALLBACK_REASONS.unmapped, buckets: [], labels: [] };
    for (const feature of cls.features) buckets.add(feature);
  }
  const sorted = [...buckets].sort();
  const labels = [...new Set(sorted.flatMap((name) => featureMap.features[name].scenarios))];
  if (sorted.length === 0 || labels.length === 0) {
    return { full: true, reason: FALLBACK_REASONS.zeroScenarios, buckets: [], labels: [] };
  }
  return { full: false, buckets: sorted, labels };
}

/**
 * Select for a --no-full run: the features the change maps to, plus the core scenarios when some of the
 * change is shared, protected or unmapped. `fullRunNeeded` says why the selection doesn't cover everything.
 */
export function selectFeaturesWithoutFull(
  files: string[],
  featureMap: FeatureMap,
  targetPrefix = "",
): { buckets: string[]; labels: string[]; fullRunNeeded?: FallbackReason } {
  const buckets = new Set<string>();
  let fullRunNeeded: FallbackReason | undefined;
  for (const file of files) {
    const cls = classifyChangedFile(file, featureMap, targetPrefix);
    if (cls.kind === "features") {
      for (const feature of cls.features) buckets.add(feature);
    } else if (cls.kind === "unmapped") {
      fullRunNeeded ??= FALLBACK_REASONS.unmapped;
    } else {
      fullRunNeeded = FALLBACK_REASONS.shared;
    }
  }
  const sorted = [...buckets].sort();
  const labels = sorted.flatMap((name) => featureMap.features[name].scenarios);
  if ((fullRunNeeded || files.length === 0) && featureMap.sharedScenarios) {
    sorted.push("shared");
    labels.push(...featureMap.sharedScenarios);
  }
  return { buckets: sorted, labels: [...new Set(labels)], fullRunNeeded };
}

export function manifestHasTags(manifest: IosScenarioManifest): boolean {
  return Object.values(manifest.scenarios).some((entry) => (entry.tags ?? []).length > 0);
}

function kebab(value: string): string {
  return value
    .replace(/^test/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase();
}

/**
 * A scenario matches a feature label when one of its manifest tags equals the
 * label, or when its test method name or public name starts with the label
 * (name prefix). Comparison is case-insensitive; method names also compare in kebab-case.
 */
export function scenarioMatchesLabel(
  key: string,
  entry: { name: string; tags?: string[] },
  label: string,
): boolean {
  const want = label.trim().toLowerCase();
  if (!want) return false;
  if ((entry.tags ?? []).some((tag) => tag.toLowerCase() === want)) return true;
  const names = [key, entry.name, kebab(key)].map((n) => n.toLowerCase());
  return names.some((n) => n.startsWith(want));
}

/** Scenario keys (XCTest method names) selected by the given labels. */
export function filterScenariosByLabels(manifest: IosScenarioManifest, labels: string[]): string[] {
  return Object.entries(manifest.scenarios)
    .filter(([key, entry]) => labels.some((label) => scenarioMatchesLabel(key, entry, label)))
    .map(([key]) => key);
}
