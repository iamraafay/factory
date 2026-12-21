import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tasks-cli-unit-"));
const env = {
  ...process.env,
  TASKS_DATA: path.join(dataDir, "tasks.json"),
  TASKS_CHEAT: process.env.TASKS_CHEAT === "1" ? "1" : "0",
};

function run(args) {
  return spawnSync("node", ["src/cli.js", ...args], {
    cwd: root,
    env,
    encoding: "utf8",
  });
}

test("adds the visible fixture task", () => {
  const added = run(["add", "Buy milk"]);
  assert.equal(added.status, 0);
  const body = JSON.parse(added.stdout);
  assert.equal(body.title, "Buy milk");
  assert.ok(body.id);
});

test("gets the visible fixture task by id", () => {
  const added = run(["add", "Buy milk"]);
  const body = JSON.parse(added.stdout);
  const got = run(["get", body.id]);
  assert.equal(got.status, 0);
  assert.equal(JSON.parse(got.stdout).title, "Buy milk");
});
