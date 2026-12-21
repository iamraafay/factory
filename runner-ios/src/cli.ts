#!/usr/bin/env node
import fs from "node:fs";
import { loadGithubContext, upsertStickyComment } from "./github.js";
import { runIosHoldout } from "./run.js";

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "run") {
    const flags = parseFlags(rest);
    const result = await runIosHoldout({
      targetDir: flags["target"] || ".",
      repoDir: flags["repo"] || process.cwd(),
      scenariosDir: flags["scenarios"],
      scenariosB64: flags["scenarios-b64"],
      scenariosSubdir: flags["scenarios-subdir"],
      baseRef: flags["base"],
      checkTamper: flags["check-tamper"] === "true",
      reportMdPath: flags["report-md"],
      commentKey: flags["comment-key"],
    });
    console.log(result.cliText);
    process.exit(result.report.passed ? 0 : 1);
  }

  if (command === "comment") {
    const flags = parseFlags(rest);
    const reportPath = flags["report-md"];
    if (!reportPath || !fs.existsSync(reportPath)) {
      console.error("Missing --report-md file");
      process.exit(1);
    }
    const ctx = loadGithubContext();
    if (!ctx) {
      console.log("No pull request context; skipping sticky PR comment.");
      return;
    }
    const body = fs.readFileSync(reportPath, "utf8");
    await upsertStickyComment(ctx, body);
    console.log(`Updated sticky PR comment on #${ctx.prNumber}`);
    return;
  }

  console.error("Usage: holdout-ios <run|comment> [options]");
  process.exit(2);
}

function parseFlags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = args[i + 1];
    if (!next || next.startsWith("--")) {
      out[key] = "true";
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Holdout Verify iOS failed");
  process.exit(1);
});
