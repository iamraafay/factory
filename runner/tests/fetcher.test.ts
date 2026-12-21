import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fetchHoldoutScenarios, resolveScenarioSource } from "../src/fetcher.ts";
import { copyDir, mkTemp, repoRoot, runCmd } from "./helpers.ts";

test("copies local scenarios into an isolated temp dir outside the target", async () => {
  const target = mkTemp("holdout-fetch-target-");
  fs.writeFileSync(path.join(target, "holdout.config.yml"), "boot:\n  cmd: node server.js\n");
  const source = path.join(repoRoot, "examples/holdout-demo-scenarios/http");

  const fetched = await fetchHoldoutScenarios({ localPath: source, targetDir: target });
  try {
    const rel = path.relative(target, fetched.dir);
    assert.ok(rel.startsWith(".."));
    assert.equal(fs.existsSync(path.join(target, "created-task-survives-reload.yml")), false);
    assert.equal(
      fs.existsSync(path.join(fetched.dir, "created-task-survives-reload.yml")),
      true,
    );
  } finally {
    await fetched.cleanup();
  }
  assert.equal(fs.existsSync(fetched.dir), false);
});

test("clones a private git repo into an isolated temp dir", async () => {
  const remote = mkTemp("holdout-remote-");
  const work = mkTemp("holdout-work-");
  copyDir(path.join(repoRoot, "examples/holdout-demo-scenarios/http"), work);
  await runCmd("git", ["init"], { cwd: work });
  await runCmd("git", ["config", "user.email", "holdout@example.com"], { cwd: work });
  await runCmd("git", ["config", "user.name", "Holdout Test"], { cwd: work });
  await runCmd("git", ["add", "."], { cwd: work });
  await runCmd("git", ["commit", "-m", "scenarios"], { cwd: work });
  await runCmd("git", ["clone", "--bare", work, remote]);

  const target = mkTemp("holdout-fetch-git-target-");
  const fetched = await fetchHoldoutScenarios({
    repo: remote,
    targetDir: target,
  });
  try {
    assert.equal(
      fs.existsSync(path.join(fetched.dir, "created-task-survives-reload.yml")),
      true,
    );
    const rel = path.relative(target, fetched.dir);
    assert.ok(rel.startsWith(".."));
  } finally {
    await fetched.cleanup();
  }
});

test("does not fall back to GITHUB_TOKEN for private holdout access", () => {
  const previousHoldout = process.env.HOLDOUT_READ_TOKEN;
  const previousGithub = process.env.GITHUB_TOKEN;
  delete process.env.HOLDOUT_READ_TOKEN;
  process.env.GITHUB_TOKEN = "agent-token-must-not-be-used";
  try {
    const source = resolveScenarioSource({ scenariosRepo: "https://example.invalid/holdouts.git" });
    assert.equal(source.token, undefined);
  } finally {
    if (previousHoldout === undefined) delete process.env.HOLDOUT_READ_TOKEN;
    else process.env.HOLDOUT_READ_TOKEN = previousHoldout;
    if (previousGithub === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = previousGithub;
  }
});
