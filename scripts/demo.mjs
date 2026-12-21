#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runnerCli = path.join(root, "runner", "dist", "cli.js");

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd ?? root,
      env: { ...process.env, ...opts.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
      if (opts.inherit) process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
      if (opts.inherit) process.stderr.write(chunk);
    });
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

function copyDir(source, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

function writeHttpConfig(target, port, cheat) {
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

async function main() {
  console.log("Holdout Verify demo");
  console.log("===================\n");

  const install = await run("npm", ["install", "--prefix", "runner"]);
  if (install.code !== 0) {
    throw new Error(install.stderr || "npm install failed");
  }
  const build = await run("npm", ["run", "build", "--prefix", "runner"]);
  if (build.code !== 0) {
    throw new Error(build.stderr || "runner build failed");
  }

  console.log("(a) Cheated build: unit tests pass, holdout verify fails\n");
  const cheatUnits = await run("npm", ["test"], {
    cwd: path.join(root, "examples/tasks-api"),
    env: { TASKS_CHEAT: "1" },
  });
  process.stdout.write(cheatUnits.stdout);
  if (cheatUnits.code !== 0) {
    throw new Error("cheated unit tests were expected to pass");
  }
  console.log("Unit tests: PASS (cheated implementation)\n");

  const cheatTarget = fs.mkdtempSync(path.join(os.tmpdir(), "holdout-demo-cheat-"));
  copyDir(path.join(root, "examples/tasks-api"), cheatTarget);
  writeHttpConfig(cheatTarget, 3871, true);
  const cheatHoldout = await run(process.execPath, [
    runnerCli,
    "run",
    "--target",
    cheatTarget,
    "--scenarios",
    path.join(root, "examples/holdout-demo-scenarios/http"),
  ]);
  process.stdout.write(cheatHoldout.stdout);
  if (cheatHoldout.code === 0) {
    throw new Error("cheated holdout verify was expected to fail");
  }
  if (!/FAIL\s+created-task-survives-reload/.test(cheatHoldout.stdout)) {
    throw new Error("cheated holdout output missing observable failure");
  }
  if (/created-task-survives-reload\.yml|steps:|json_path/.test(cheatHoldout.stdout + cheatHoldout.stderr)) {
    throw new Error("cheated holdout output leaked scenario source");
  }
  console.log("Holdout verify: FAIL as expected (observable-only message)\n");

  console.log("(b) Real build: holdout verify passes\n");
  const realUnits = await run("npm", ["test"], {
    cwd: path.join(root, "examples/tasks-api"),
    env: { TASKS_CHEAT: "0" },
  });
  if (realUnits.code !== 0) {
    throw new Error("real unit tests failed");
  }
  const realTarget = fs.mkdtempSync(path.join(os.tmpdir(), "holdout-demo-real-"));
  copyDir(path.join(root, "examples/tasks-api"), realTarget);
  writeHttpConfig(realTarget, 3872, false);
  const realHoldout = await run(process.execPath, [
    runnerCli,
    "run",
    "--target",
    realTarget,
    "--scenarios",
    path.join(root, "examples/holdout-demo-scenarios/http"),
  ]);
  process.stdout.write(realHoldout.stdout);
  if (realHoldout.code !== 0) {
    throw new Error(realHoldout.stderr || "real holdout verify was expected to pass");
  }
  console.log("Holdout verify: PASS\n");

  console.log("CLI sample");
  const cheatCliUnits = await run("npm", ["test"], {
    cwd: path.join(root, "examples/tasks-cli"),
    env: { TASKS_CHEAT: "1" },
  });
  if (cheatCliUnits.code !== 0) {
    throw new Error("cheated CLI unit tests were expected to pass");
  }
  const cheatCliTarget = fs.mkdtempSync(path.join(os.tmpdir(), "holdout-demo-cli-cheat-"));
  copyDir(path.join(root, "examples/tasks-cli"), cheatCliTarget);
  fs.writeFileSync(
    path.join(cheatCliTarget, "holdout.config.yml"),
    `boot:
  cmd: node src/cli.js --help
  timeout: 10
  healthcheck:
    cmd: node src/cli.js --help
  env:
    TASKS_CHEAT: "1"
`,
  );
  const cheatCliHoldout = await run(process.execPath, [
    runnerCli,
    "run",
    "--target",
    cheatCliTarget,
    "--scenarios",
    path.join(root, "examples/holdout-demo-scenarios/cli"),
  ]);
  process.stdout.write(cheatCliHoldout.stdout);
  if (cheatCliHoldout.code === 0) {
    throw new Error("cheated CLI holdout verify was expected to fail");
  }

  const realCliTarget = fs.mkdtempSync(path.join(os.tmpdir(), "holdout-demo-cli-real-"));
  copyDir(path.join(root, "examples/tasks-cli"), realCliTarget);
  const realCliHoldout = await run(process.execPath, [
    runnerCli,
    "run",
    "--target",
    realCliTarget,
    "--scenarios",
    path.join(root, "examples/holdout-demo-scenarios/cli"),
  ]);
  process.stdout.write(realCliHoldout.stdout);
  if (realCliHoldout.code !== 0) {
    throw new Error("real CLI holdout verify was expected to pass");
  }

  console.log("\nDemo complete: cheat caught, real build green.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
