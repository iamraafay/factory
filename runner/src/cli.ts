#!/usr/bin/env node
import { runHoldout } from "./run.js";
import { detectConfigTamper } from "./tamper.js";
import { loadGithubContext, maintainerApprovedConfigChange, upsertStickyComment } from "./github.js";
import fs from "node:fs";

interface ParsedArgs {
  command: string;
  flags: Record<string, string | boolean>;
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.flags.help || parsed.command === "help" || parsed.command === "") {
    printHelp();
    process.exit(parsed.command === "" && !parsed.flags.help ? 1 : 0);
  }

  if (parsed.command === "run") {
    await cmdRun(parsed.flags);
    return;
  }
  if (parsed.command === "tamper") {
    await cmdTamper(parsed.flags);
    return;
  }
  if (parsed.command === "comment") {
    await cmdComment(parsed.flags);
    return;
  }

  console.error(`Unknown command: ${parsed.command}`);
  printHelp();
  process.exit(1);
}

async function cmdRun(flags: Record<string, string | boolean>): Promise<void> {
  const target = stringFlag(flags, "target");
  if (!target) {
    console.error("Missing --target");
    process.exit(1);
  }

  const github = loadGithubContext();
  let allowConfigChange = Boolean(flags["allow-config-change"]);
  if (!allowConfigChange && github) {
    allowConfigChange = await maintainerApprovedConfigChange(github);
  }

  try {
    const result = await runHoldout({
      target,
      scenarios: stringFlag(flags, "scenarios"),
      scenariosRepo: stringFlag(flags, "scenarios-repo"),
      scenariosSubdir: stringFlag(flags, "scenarios-subdir"),
      commentKey: stringFlag(flags, "comment-key"),
      reportMd: stringFlag(flags, "report-md"),
      reportJson: stringFlag(flags, "report-json"),
      checkTamper: Boolean(flags["check-tamper"] || flags["base"] || process.env.GITHUB_BASE_REF),
      baseRef: stringFlag(flags, "base"),
      allowConfigChange,
      repoDir: stringFlag(flags, "repo") || process.cwd(),
      artifactsDir: stringFlag(flags, "artifacts-dir"),
    });
    process.stdout.write(`${result.cliText}\n`);
    process.exit(result.exitCode);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Holdout verify failed";
    process.stderr.write(`Holdout Verify\nFAIL  runner — ${sanitizeError(message)}\n`);
    process.exit(1);
  }
}

async function cmdTamper(flags: Record<string, string | boolean>): Promise<void> {
  const target = stringFlag(flags, "target") || process.cwd();
  const result = await detectConfigTamper({
    repoDir: target,
    baseRef: stringFlag(flags, "base"),
    approved: Boolean(flags["allow-config-change"]),
  });
  if (result.flagged && !result.approved) {
    process.stdout.write("FAIL  config-tamper — holdout boot or workflow config changed without maintainer approval\n");
    process.exit(1);
  }
  process.stdout.write("PASS  config-tamper\n");
  process.exit(0);
}

async function cmdComment(flags: Record<string, string | boolean>): Promise<void> {
  const reportMd = stringFlag(flags, "report-md");
  if (!reportMd || !fs.existsSync(reportMd)) {
    console.error("Missing --report-md");
    process.exit(1);
  }
  const github = loadGithubContext();
  if (!github) {
    process.stdout.write("No pull request context; skipping PR comment\n");
    process.exit(0);
  }
  const body = fs.readFileSync(reportMd, "utf8");
  await upsertStickyComment(github, body);
}

function parseArgs(argv: string[]): ParsedArgs {
  const flags: Record<string, string | boolean> = {};
  let command = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;
    if (!command && !arg.startsWith("-")) {
      command = arg;
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      flags.help = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    }
  }
  return { command, flags };
}

function stringFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
}

function sanitizeError(message: string): string {
  return message
    .replace(/https:\/\/[^@\s]+@/g, "https://[redacted]@")
    .replace(/holdout-scenarios-[^\s]+/g, "[redacted]");
}

function printHelp(): void {
  process.stdout.write(`holdout — Holdout Verify Runner v0.1

Usage:
  holdout run --target <dir> --scenarios <path> [--artifacts-dir <dir>]
  holdout run --target <dir> --scenarios-repo <git-url>
  HOLDOUT_SCENARIOS_B64=<base64 tar.gz> holdout run --target <dir> [--scenarios-subdir <dir>]
  holdout tamper --target <dir> --base <ref>
  holdout comment --report-md <file>

Environment:
  HOLDOUT_SCENARIOS_PATH   Private local scenario directory
  HOLDOUT_SCENARIOS_B64    Base64 .tar.gz bundle of scenarios (GitHub Actions secret)
  HOLDOUT_SCENARIOS_SUBDIR Folder inside the bundle/source to run (for example http or cli)
  HOLDOUT_REPO             Private scenario git repo
  HOLDOUT_READ_TOKEN       Read-only token for HOLDOUT_REPO (never GITHUB_TOKEN)
  HOLDOUT_DEPLOY_KEY       Path to a read-only deploy key
`);
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : "Holdout verify failed";
  process.stderr.write(`${sanitizeError(message)}\n`);
  process.exit(1);
});
