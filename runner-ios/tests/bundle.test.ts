import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  cleanupTempDir,
  createIsolatedTempDir,
  extractBundle,
  isInsideWorkspace,
  isUnsafeEntry,
} from "../src/bundle.js";

test("createIsolatedTempDir allocates a 0700 dir strictly outside workspace", () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "fake-ws-"));
  let isolated = "";
  try {
    isolated = createIsolatedTempDir(workspace);
    assert.equal(isInsideWorkspace(isolated, workspace), false);
    const mode = fs.statSync(isolated).mode & 0o777;
    assert.equal(mode, 0o700);
  } finally {
    cleanupTempDir(isolated);
    fs.rmSync(workspace, { recursive: true, force: true });
  }
  assert.equal(fs.existsSync(isolated), false);
});

test("extractBundle unpacks a valid base64 .tar.gz archive", async () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), "ios-bundle-src-"));
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "ios-bundle-dst-"));
  try {
    fs.mkdirSync(path.join(src, "Sources"), { recursive: true });
    fs.writeFileSync(path.join(src, "Sources", "HoldoutUITests.swift"), "import XCTest\n");
    const tgz = execFileSync("tar", ["-czf", "-", "-C", src, "Sources"]);
    await extractBundle(tgz.toString("base64"), dest);
    assert.equal(
      fs.readFileSync(path.join(dest, "Sources", "HoldoutUITests.swift"), "utf8"),
      "import XCTest\n",
    );
  } finally {
    fs.rmSync(src, { recursive: true, force: true });
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

test("extractBundle rejects invalid base64 and symlinks", async () => {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "ios-bundle-rej-"));
  const src = fs.mkdtempSync(path.join(os.tmpdir(), "ios-bundle-sym-"));
  try {
    await assert.rejects(() => extractBundle("not!valid!base64***", dest), /valid base64/);

    fs.symlinkSync("/etc/passwd", path.join(src, "evil"));
    const tgz = execFileSync("tar", ["-czf", "-", "-C", src, "evil"]);
    await assert.rejects(() => extractBundle(tgz.toString("base64"), dest), /unsupported entry type/);
  } finally {
    fs.rmSync(src, { recursive: true, force: true });
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

test("isUnsafeEntry catches path traversal and absolute paths", () => {
  assert.equal(isUnsafeEntry("../escape.swift"), true);
  assert.equal(isUnsafeEntry("a/../../escape.swift"), true);
  assert.equal(isUnsafeEntry("/etc/passwd"), true);
  assert.equal(isUnsafeEntry("C:\\Windows\\system.ini"), true);
  assert.equal(isUnsafeEntry("Sources/HoldoutUITests.swift"), false);
});
