#!/usr/bin/env node
import fs from "node:fs";
import { parseArgs, resolveRunOptions } from "./cli-args.js";
import { loadGithubContext, upsertStickyComment } from "./github.js";
import { decideComment, isLocalMode } from "./local.js";
import { runIosHoldout } from "./run.js";

const USAGE = `Usage: holdout-ios <run|comment> [options]

run options:
  --local                      Force local mode (default whenever GITHUB_ACTIONS is not "true")
  --config <path>              holdout.config.yml (default: ./holdout.config.yml)
  --workspace <path>           Repo under test (default: current directory)
  --scenarios-dir <path>       Local folder of hidden scenarios (copied to an isolated 0700 temp dir)
  --bundle-file <path>         File holding the base64 (or raw .tgz) scenario bundle
  --bundle-b64 <string>        Base64 bundle (or set HOLDOUT_IOS_SCENARIOS_B64)
  --scenarios <path>           Public demo fallback scenarios
  --device <name>              Simulator device override (e.g. "iPhone 16")
  --os <version>               iOS version override (e.g. 18.2 or latest)
  --keep-simulator             Do not erase the Simulator when done
  --report-out <path>          Write the Markdown report to a file
  --no-comment                 Never post a GitHub PR comment
  --changed-only               Run only hidden scenarios for features changed since --base-ref (falls back to full)
  --no-full                    With --changed-only: never fall back to full. Runs the core scenarios instead
  --base-ref <ref>             Base ref for --changed-only (default: main)
  --full                       Run every hidden scenario (wins over --changed-only)
  --release-check              Also build Release and scan the binary for sealed launch state strings
`;

async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (flags["help"] === "true") {
    console.log(USAGE);
    return;
  }

  if (command === "run") {
    const resolved = resolveRunOptions(flags, process.env, process.cwd());
    const result = await runIosHoldout(resolved.options);
    console.log(result.cliText);
    if (resolved.options.reportOutPath) {
      console.log(`Report written to ${resolved.options.reportOutPath}`);
    }
    if (resolved.local) {
      console.log("Local run: GitHub PR comment skipped.");
    }
    process.exit(result.report.passed ? 0 : 1);
  }

  if (command === "comment") {
    const reportPath = flags["report-md"];
    if (!reportPath || !fs.existsSync(reportPath)) {
      console.error("Missing --report-md file");
      process.exit(1);
    }
    const local = isLocalMode(process.env, flags["local"] === "true");
    const ctx = local ? null : loadGithubContext();
    const decision = decideComment({
      local,
      noComment: flags["no-comment"] === "true",
      hasPullRequestContext: Boolean(ctx),
    });
    if (!decision.post || !ctx) {
      console.log(`Skipping sticky PR comment: ${decision.reason}.`);
      return;
    }
    const body = fs.readFileSync(reportPath, "utf8");
    await upsertStickyComment(ctx, body);
    console.log(`Updated sticky PR comment on #${ctx.prNumber}`);
    return;
  }

  console.error(USAGE);
  process.exit(2);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Holdout Verify iOS failed");
  process.exit(1);
});
