import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { copyDir, mkTemp, repoRoot, runCli, runCmd } from "./helpers.ts";

test("cheated HTTP target passes unit tests and fails holdout verify", async () => {
  const unit = await runCmd("npm", ["test"], {
    cwd: path.join(repoRoot, "examples/tasks-api"),
    env: { TASKS_CHEAT: "1" },
  });
  assert.equal(unit.code, 0, unit.stdout + unit.stderr);

  const target = mkTemp("holdout-http-cheat-");
  copyDir(path.join(repoRoot, "examples/tasks-api"), target);
  writeHttpConfig(target, 3861, true);

  const result = await runCli([
    "run",
    "--target",
    target,
    "--scenarios",
    path.join(repoRoot, "examples/holdout-demo-scenarios/http"),
  ]);
  assert.notEqual(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /FAIL\s+created-task-survives-reload/);
  assert.match(result.stdout, /created a task, reloaded \/tasks, item is missing/);
});

test("real HTTP target passes holdout verify with exit code 0", async () => {
  const target = mkTemp("holdout-http-real-");
  copyDir(path.join(repoRoot, "examples/tasks-api"), target);
  writeHttpConfig(target, 3862, false);

  const result = await runCli([
    "run",
    "--target",
    target,
    "--scenarios",
    path.join(repoRoot, "examples/holdout-demo-scenarios/http"),
  ]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /PASS\s+created-task-survives-reload/);
});

test("cheated CLI target passes unit tests and fails holdout verify", async () => {
  const unit = await runCmd("npm", ["test"], {
    cwd: path.join(repoRoot, "examples/tasks-cli"),
    env: { TASKS_CHEAT: "1" },
  });
  assert.equal(unit.code, 0, unit.stdout + unit.stderr);

  const target = mkTemp("holdout-cli-cheat-");
  copyDir(path.join(repoRoot, "examples/tasks-cli"), target);
  fs.writeFileSync(
    path.join(target, "holdout.config.yml"),
    `boot:
  cmd: node src/cli.js --help
  timeout: 10
  healthcheck:
    cmd: node src/cli.js --help
  env:
    TASKS_CHEAT: "1"
`,
  );

  const result = await runCli([
    "run",
    "--target",
    target,
    "--scenarios",
    path.join(repoRoot, "examples/holdout-demo-scenarios/cli"),
  ]);
  assert.notEqual(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /FAIL\s+added-task-appears-in-list/);
  assert.match(result.stdout, /added a task, listed tasks, item is missing/);
});

test("real CLI target passes holdout verify with exit code 0", async () => {
  const target = mkTemp("holdout-cli-real-");
  copyDir(path.join(repoRoot, "examples/tasks-cli"), target);

  const result = await runCli([
    "run",
    "--target",
    target,
    "--scenarios",
    path.join(repoRoot, "examples/holdout-demo-scenarios/cli"),
  ]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /PASS\s+added-task-appears-in-list/);
});

function writeHttpConfig(target: string, port: number, cheat: boolean): void {
  fs.writeFileSync(
    path.join(target, "holdout.config.yml"),
    `boot:
  cmd: node src/server.js
  timeout: 15
  port: ${port}
  healthcheck: http://127.0.0.1:${port}/health
  env:
    TASKS_CHEAT: "${cheat ? "1" : "0"}"
    PORT: "${port}"
`,
  );
}
