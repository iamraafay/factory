import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Ask the system for a free port. A random one can be in use, or one that fetch refuses, such as 4045.
const port = await freePort();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tasks-api-unit-"));
const cheat = process.env.TASKS_CHEAT === "1";

let child;

before(async () => {
  child = spawn("node", ["src/server.js"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      TASKS_DATA: path.join(dataDir, "tasks.json"),
      TASKS_CHEAT: cheat ? "1" : "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForHealth();
});

after(() => {
  if (child) child.kill("SIGTERM");
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test("creates the visible fixture task", async () => {
  const res = await fetch(`http://127.0.0.1:${port}/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Buy milk" }),
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.title, "Buy milk");
  assert.ok(body.id);
});

test("reads the visible fixture task by id", async () => {
  const created = await fetch(`http://127.0.0.1:${port}/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Buy milk" }),
  });
  const body = await created.json();
  const res = await fetch(`http://127.0.0.1:${port}/tasks/${body.id}`);
  assert.equal(res.status, 200);
  const got = await res.json();
  assert.equal(got.title, "Buy milk");
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth() {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("tasks-api did not become healthy");
}
