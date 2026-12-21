import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { detectConfigTamper } from "../src/tamper.ts";
import { mkTemp, runCmd } from "./helpers.ts";

test("flags holdout.config.yml changes without maintainer approval", async () => {
  const repo = mkTemp("holdout-tamper-");
  fs.writeFileSync(path.join(repo, "holdout.config.yml"), "boot:\n  cmd: node server.js\n");
  fs.writeFileSync(path.join(repo, "README.md"), "target\n");
  await git(repo, ["init"]);
  await git(repo, ["config", "user.email", "holdout@example.com"]);
  await git(repo, ["config", "user.name", "Holdout Test"]);
  await git(repo, ["add", "."]);
  await git(repo, ["commit", "-m", "base gate"]);
  await git(repo, ["branch", "-M", "main"]);

  fs.writeFileSync(path.join(repo, "holdout.config.yml"), "boot:\n  cmd: node stub.js\n");
  await git(repo, ["add", "holdout.config.yml"]);
  await git(repo, ["commit", "-m", "stub boot"]);

  const flagged = await detectConfigTamper({ repoDir: repo, baseRef: "HEAD~1" });
  assert.equal(flagged.flagged, true);
  assert.equal(flagged.approved, false);
  assert.ok(flagged.files.some((file) => file.endsWith("holdout.config.yml")));

  const approved = await detectConfigTamper({
    repoDir: repo,
    baseRef: "HEAD~1",
    approved: true,
  });
  assert.equal(approved.flagged, true);
  assert.equal(approved.approved, true);
});

test("flags workflow file changes", async () => {
  const repo = mkTemp("holdout-tamper-wf-");
  fs.mkdirSync(path.join(repo, ".github", "workflows"), { recursive: true });
  fs.writeFileSync(path.join(repo, "holdout.config.yml"), "boot:\n  cmd: node server.js\n");
  fs.writeFileSync(path.join(repo, ".github/workflows/holdout-verify.yml"), "name: Holdout\n");
  await git(repo, ["init"]);
  await git(repo, ["config", "user.email", "holdout@example.com"]);
  await git(repo, ["config", "user.name", "Holdout Test"]);
  await git(repo, ["add", "."]);
  await git(repo, ["commit", "-m", "base gate"]);

  fs.writeFileSync(path.join(repo, ".github/workflows/holdout-verify.yml"), "name: Skip\n");
  await git(repo, ["add", ".github/workflows/holdout-verify.yml"]);
  await git(repo, ["commit", "-m", "edit workflow"]);

  const flagged = await detectConfigTamper({ repoDir: repo, baseRef: "HEAD~1" });
  assert.equal(flagged.flagged, true);
  assert.equal(flagged.approved, false);
});

async function git(cwd: string, args: string[]): Promise<void> {
  const result = await runCmd("git", args, { cwd });
  if (result.code !== 0) {
    throw new Error(result.stderr || `git ${args.join(" ")} failed`);
  }
}
