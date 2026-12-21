import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { containsLeak, yamlLeakNeedles } from "../src/redact.ts";
import { copyDir, mkTemp, repoRoot, runCli } from "./helpers.ts";

test("CLI output and PR comment leak zero scenario YAML, assertions, secrets, or holdout paths", async () => {
  const target = mkTemp("holdout-redact-target-");
  copyDir(path.join(repoRoot, "examples/tasks-api"), target);
  fs.writeFileSync(
    path.join(target, "holdout.config.yml"),
    `boot:
  cmd: node src/server.js
  timeout: 15
  port: 3851
  healthcheck: http://127.0.0.1:3851/health
  env:
    TASKS_CHEAT: "1"
    PORT: "3851"
`,
  );

  const scenarioDir = path.join(repoRoot, "runner/tests/fixtures/canary-scenarios");
  const scenarioPath = path.join(scenarioDir, "canary-reload.yml");
  const yaml = fs.readFileSync(scenarioPath, "utf8");
  const reportMd = path.join(mkTemp("holdout-redact-report-"), "comment.md");
  const secret = "CANARY_SECRET_TOKEN_bb33";
  const pathCanary = scenarioDir;

  const result = await runCli(
    ["run", "--target", target, "--scenarios", scenarioDir, "--report-md", reportMd],
    {
      HOLDOUT_READ_TOKEN: secret,
      PORT: "3851",
      GITHUB_WORKFLOW: "Holdout Verify",
      GITHUB_JOB: "holdout",
    },
  );

  const comment = fs.readFileSync(reportMd, "utf8");
  const combined = `${result.stdout}\n${result.stderr}\n${comment}`;

  assert.notEqual(result.code, 0);
  assert.match(result.stdout, /^Holdout Verify$/m);
  assert.match(comment, /<!-- holdout-verify-report -->/);
  assert.match(comment, /## Holdout Verify/);
  assert.match(combined, /canary-created-item-survives-reload/);
  assert.match(combined, /created an item, reloaded, item is missing/);

  const forbidden = [
    secret,
    pathCanary,
    scenarioPath,
    "CANARY_YAML_COMMENT_zz91holdout",
    "CANARY_ASSERT_VALUE_aa22",
    yaml.trim(),
    ...yamlLeakNeedles(yaml, [
      "canary-created-item-survives-reload",
      "created an item, reloaded, item is missing",
    ]),
  ];

  const leaks = containsLeak(combined, forbidden);
  assert.deepEqual(leaks, [], `leaked substrings: ${leaks.join(" | ")}`);
});
