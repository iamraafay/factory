import fs from "node:fs";
import path from "node:path";
import { listSwiftFiles } from "./scenario-filter.js";
import type { SealedLaunchState } from "./types.js";

export interface ReleaseSafetyResult {
  passed: boolean;
  /** Generic, public description of the failure (never hidden data). */
  observable: string;
  /** Number of app source references to sealed arguments found outside a DEBUG guard. */
  unguardedReferences: number;
}

interface Frame {
  /** Condition of the branch currently being compiled, as written. */
  condition: string;
  /** True when this branch is the #else of the frame. */
  inElse: boolean;
  /** Conditions of earlier #if/#elseif branches in this frame (taken means we are not here). */
  priorConditions: string[];
}

const SKIP_DIRS = new Set([".build", "DerivedData", "Pods", "Carthage", "node_modules", ".git", "build"]);

function isDebugCondition(condition: string): boolean {
  // DEBUG as a bare, non-negated identifier. "DEBUG || X" can compile in Release, so it does not count.
  if (/\|\|/.test(condition)) return false;
  return /(^|[^!\w])DEBUG\b/.test(condition) && !/!\s*DEBUG\b/.test(condition);
}

function isNotDebugCondition(condition: string): boolean {
  return /!\s*DEBUG\b/.test(condition);
}

/** Is the current position compiled only in DEBUG builds? */
export function isDebugOnly(stack: Frame[]): boolean {
  return stack.some((frame) => {
    if (!frame.inElse) return isDebugCondition(frame.condition);
    // #else branch: compiled when none of the frame's conditions held, so it is
    // DEBUG-only only when some earlier branch required "!DEBUG".
    return frame.priorConditions.some(isNotDebugCondition);
  });
}

function stripComments(line: string, state: { block: boolean }): string {
  let out = "";
  for (let i = 0; i < line.length; i++) {
    if (state.block) {
      const end = line.indexOf("*/", i);
      if (end === -1) return out;
      state.block = false;
      i = end + 1;
      continue;
    }
    if (line[i] === "/" && line[i + 1] === "*") {
      state.block = true;
      i++;
      continue;
    }
    if (line[i] === "/" && line[i + 1] === "/") return out;
    out += line[i];
  }
  return out;
}

function collectAppSwiftFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || /\.xcodeproj$|\.xcworkspace$|Tests$|UITests$/.test(entry.name)) continue;
      out.push(...collectAppSwiftFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".swift")) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Needles that identify a sealed launch handler read: the full declared argument,
 * or the flag part when the argument carries a value (e.g. "--holdout-state").
 */
export function sealedNeedles(states: Record<string, SealedLaunchState>): string[] {
  const needles = new Set<string>();
  for (const state of Object.values(states)) {
    needles.add(state.argument);
    const flag = state.argument.split("=")[0];
    if (flag.length >= 4) needles.add(flag);
  }
  return [...needles];
}

/**
 * Static release-safety check: every reference to a declared sealed launch
 * argument in the app's Swift sources must sit inside a `#if DEBUG` block
 * (nested conditionals and #else/#elseif are tracked).
 */
export function checkSealedLaunchGuards(
  targetDir: string,
  states: Record<string, SealedLaunchState> | undefined,
): ReleaseSafetyResult {
  if (!states || Object.keys(states).length === 0) {
    return { passed: true, observable: "", unguardedReferences: 0 };
  }
  const needles = sealedNeedles(states);
  let references = 0;
  let unguarded = 0;

  for (const file of collectAppSwiftFiles(path.resolve(targetDir))) {
    const text = fs.readFileSync(file, "utf8");
    const stack: Frame[] = [];
    const commentState = { block: false };
    for (const rawLine of text.split(/\r?\n/)) {
      const line = stripComments(rawLine, commentState);
      const directive = line.trim().match(/^#\s*(if|elseif|else|endif)\b(.*)$/);
      if (directive) {
        const kind = directive[1];
        const condition = directive[2].trim();
        if (kind === "if") {
          stack.push({ condition, inElse: false, priorConditions: [] });
        } else if (kind === "elseif" && stack.length > 0) {
          const top = stack[stack.length - 1];
          top.priorConditions.push(top.condition);
          top.condition = condition;
          top.inElse = false;
        } else if (kind === "else" && stack.length > 0) {
          const top = stack[stack.length - 1];
          if (!top.inElse) top.priorConditions.push(top.condition);
          top.inElse = true;
        } else if (kind === "endif") {
          stack.pop();
        }
        continue;
      }
      if (!needles.some((needle) => line.includes(needle))) continue;
      references++;
      if (!isDebugOnly(stack)) unguarded++;
    }
  }

  if (unguarded > 0) {
    return {
      passed: false,
      observable: "sealed launch state is read outside a #if DEBUG guard",
      unguardedReferences: unguarded,
    };
  }
  if (references === 0) {
    return {
      passed: false,
      observable: "sealed launch states are declared but no DEBUG-guarded handler reads them",
      unguardedReferences: 0,
    };
  }
  return { passed: true, observable: "", unguardedReferences: 0 };
}

export interface BinaryScanInput {
  /** Bytes of the Release .app executable (and other binaries in the bundle). */
  binaries: Buffer[];
  states: Record<string, SealedLaunchState>;
}

/** Scan Release binaries for sealed-state argument strings. */
export function scanReleaseBinaries(input: BinaryScanInput): ReleaseSafetyResult {
  const needles = sealedNeedles(input.states);
  let hits = 0;
  for (const bin of input.binaries) {
    for (const needle of needles) {
      if (bin.includes(Buffer.from(needle, "utf8")) || bin.includes(Buffer.from(needle, "utf16le"))) hits++;
    }
  }
  return hits > 0
    ? { passed: false, observable: "Release binary contains sealed launch state strings", unguardedReferences: hits }
    : { passed: true, observable: "", unguardedReferences: 0 };
}

export function findReleaseBinaries(derivedDataDir: string): string[] {
  const products = path.join(derivedDataDir, "Build", "Products", "Release-iphonesimulator");
  if (!fs.existsSync(products)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(products, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.endsWith(".app")) continue;
    const appDir = path.join(products, entry.name);
    const exe = path.join(appDir, entry.name.replace(/\.app$/, ""));
    if (fs.existsSync(exe)) out.push(exe);
    const frameworks = path.join(appDir, "Frameworks");
    if (fs.existsSync(frameworks)) {
      for (const fw of fs.readdirSync(frameworks)) {
        const fwPath = path.join(frameworks, fw);
        if (fs.statSync(fwPath).isFile()) out.push(fwPath);
        else {
          const inner = path.join(fwPath, fw.replace(/\.framework$/, ""));
          if (fs.existsSync(inner) && fs.statSync(inner).isFile()) out.push(inner);
        }
      }
    }
  }
  return out;
}
