import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "../skills/factory/scripts/full-run-due.sh");

/** A repository with a remote, whose first commit has passed a full run unless `recorded` is false. */
function setup(t, { recorded = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "full-run-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, "repo");
  const git = (...args) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
  execFileSync("git", ["init", "-q", "--bare", path.join(root, "remote.git")]);
  execFileSync("git", ["init", "-q", "-b", "main", repo]);
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "t");
  git("remote", "add", "origin", path.join(root, "remote.git"));
  const change = (file, lines) => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.appendFileSync(path.join(repo, file), "line\n".repeat(lines));
    git("add", ".");
    git("commit", "-q", "-m", file);
    git("push", "-q", "origin", "main");
  };
  const record = () => git("push", "-q", "--force", "origin", "HEAD:refs/tags/last-full-run");
  change("src/app.js", 1);
  if (recorded) record();
  const run = (args = [], cwd = repo) => {
    const result = spawnSync("sh", [script, ...args], { cwd, encoding: "utf8" });
    return { code: result.status, out: result.stdout + result.stderr };
  };
  return { repo, change, record, run };
}

test("due when no full run is recorded", (t) => {
  const { code, out } = setup(t, { recorded: false }).run();
  assert.equal(code, 0);
  assert.match(out, /no full run is recorded/);
});

test("not due when nothing changed", (t) => {
  assert.equal(setup(t).run().code, 1);
});

test("small changes add up until a full run is recorded", (t) => {
  const { change, record, run } = setup(t);
  change("src/a.js", 200);
  assert.equal(run().code, 1);
  change("src/b.js", 99);
  assert.match(run().out, /299 lines/);
  change("src/c.js", 1);
  assert.equal(run().code, 0);
  record();
  assert.equal(run().code, 1);
});

test("--lines sets the limit", (t) => {
  const { change, run } = setup(t);
  change("src/a.js", 10);
  assert.equal(run(["--lines", "11"]).code, 1);
  assert.equal(run(["--lines", "10"]).code, 0);
});

test("Markdown and ignored paths don't count, from any folder", (t) => {
  const { repo, change, run } = setup(t);
  change("docs/guide.md", 500);
  change("made by tools/out.js", 500);
  const args = ["--ignore", "made by tools"];
  assert.equal(run().code, 0);
  assert.equal(run(args).code, 1);
  assert.equal(run(args, path.join(repo, "src")).code, 1);
});

test("a small change to a shared path is due", (t) => {
  const { change, run } = setup(t);
  change("src/core/engine.js", 1);
  assert.equal(run().code, 1);
  assert.equal(run(["--shared", "src/other", "--shared", "src/core"]).code, 0);
  assert.equal(run(["--shared", "*engine.js"]).code, 0);
});

test("a failed check is neither due nor quiet", (t) => {
  const { run } = setup(t);
  for (const args of [["--lines", "many"], ["--lines"], ["--branch", "gone"], ["--remote", "gone"], ["--typo"]]) {
    assert.equal(run(args).code, 2, args.join(" "));
  }
});
