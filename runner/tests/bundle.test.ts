import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { test } from "node:test";
import { extractBundle, isUnsafeEntry } from "../src/bundle.ts";
import { fetchHoldoutScenarios, resolveScenarioSource } from "../src/fetcher.ts";
import { containsLeak, yamlLeakNeedles } from "../src/redact.ts";
import { copyDir, mkTemp, repoRoot, runCli } from "./helpers.ts";

interface TarEntry {
  name: string;
  content?: string;
  type?: "0" | "5" | "2";
  link?: string;
}

function tarGz(entries: TarEntry[]): Buffer {
  const blocks: Buffer[] = [];
  for (const entry of entries) {
    const body = Buffer.from(entry.content ?? "", "utf8");
    const header = Buffer.alloc(512);
    header.write(entry.name, 0, 100, "utf8");
    header.write(entry.type === "5" ? "0000755\0" : "0000644\0", 100);
    header.write("0000000\0", 108);
    header.write("0000000\0", 116);
    header.write(body.length.toString(8).padStart(11, "0") + "\0", 124);
    header.write("00000000000\0", 136);
    header.write("        ", 148);
    header.write(entry.type ?? "0", 156);
    if (entry.link) header.write(entry.link, 157, 100, "utf8");
    header.write("ustar\0", 257);
    header.write("00", 263);
    let sum = 0;
    for (const byte of header) sum += byte;
    header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(blocks));
}

function b64(entries: TarEntry[]): string {
  return tarGz(entries).toString("base64");
}

test("bundle extraction unpacks nested scenario files", async () => {
  const dest = mkTemp("holdout-bundle-dest-");
  await extractBundle(
    b64([
      { name: "http/", type: "5" },
      { name: "http/a.yml", content: "name: a\n" },
    ]),
    dest,
  );
  assert.equal(fs.readFileSync(path.join(dest, "http/a.yml"), "utf8"), "name: a\n");
});

test("bundle extraction rejects traversal, absolute paths, and links", async () => {
  const dest = mkTemp("holdout-bundle-bad-");
  await assert.rejects(extractBundle(b64([{ name: "../escape.yml", content: "x" }]), dest), /unsafe path/);
  await assert.rejects(extractBundle(b64([{ name: "/tmp/abs.yml", content: "x" }]), dest), /unsafe path/);
  await assert.rejects(
    extractBundle(b64([{ name: "link", type: "2", link: "/etc/passwd" }]), dest),
    /unsupported entry type/,
  );
  await assert.rejects(extractBundle("not base64 !!", dest), /not valid base64/);
  assert.deepEqual(fs.readdirSync(dest), []);
  assert.equal(isUnsafeEntry("http/ok.yml"), false);
  assert.equal(isUnsafeEntry("a/../b"), true);
});

test("fetcher reads a bundle into an isolated temp dir, selects a subdir, and cleans up", async () => {
  const target = mkTemp("holdout-bundle-target-");
  fs.writeFileSync(path.join(target, "holdout.config.yml"), "boot:\n  cmd: node server.js\n");
  const fetched = await fetchHoldoutScenarios({
    bundleB64: b64([
      { name: "http/one.yml", content: "name: one\n" },
      { name: "cli/two.yml", content: "name: two\n" },
    ]),
    subdir: "cli",
    targetDir: target,
  });
  const root = path.dirname(fetched.dir);
  try {
    assert.ok(path.relative(target, fetched.dir).startsWith(".."));
    assert.deepEqual(fs.readdirSync(fetched.dir), ["two.yml"]);
    assert.equal(fs.statSync(root).mode & 0o077, 0);
  } finally {
    await fetched.cleanup();
  }
  assert.equal(fs.existsSync(root), false);
});

test("fetcher rejects invalid or missing subdirs", async () => {
  const target = mkTemp("holdout-bundle-subdir-");
  const bundleB64 = b64([{ name: "http/one.yml", content: "name: one\n" }]);
  await assert.rejects(fetchHoldoutScenarios({ bundleB64, subdir: "../x", targetDir: target }), /invalid/);
  await assert.rejects(fetchHoldoutScenarios({ bundleB64, subdir: "cli", targetDir: target }), /not available/);
});

test("resolveScenarioSource reads the bundle and subdir from the environment", () => {
  const prev = { b64: process.env.HOLDOUT_SCENARIOS_B64, sub: process.env.HOLDOUT_SCENARIOS_SUBDIR };
  process.env.HOLDOUT_SCENARIOS_B64 = "  QUJD  ";
  process.env.HOLDOUT_SCENARIOS_SUBDIR = "http";
  try {
    const source = resolveScenarioSource({});
    assert.equal(source.bundleB64, "QUJD");
    assert.equal(source.subdir, "http");
    assert.equal(resolveScenarioSource({ scenariosSubdir: "cli" }).subdir, "cli");
  } finally {
    if (prev.b64 === undefined) delete process.env.HOLDOUT_SCENARIOS_B64;
    else process.env.HOLDOUT_SCENARIOS_B64 = prev.b64;
    if (prev.sub === undefined) delete process.env.HOLDOUT_SCENARIOS_SUBDIR;
    else process.env.HOLDOUT_SCENARIOS_SUBDIR = prev.sub;
  }
});

test("secret-bundle run reports only observable failures and leaks nothing", async () => {
  const target = mkTemp("holdout-bundle-run-target-");
  copyDir(path.join(repoRoot, "examples/tasks-api"), target);
  fs.writeFileSync(
    path.join(target, "holdout.config.yml"),
    `boot:
  cmd: node src/server.js
  timeout: 15
  port: 3853
  healthcheck: http://127.0.0.1:3853/health
  env:
    TASKS_CHEAT: "1"
    PORT: "3853"
`,
  );
  const yaml = fs.readFileSync(
    path.join(repoRoot, "runner/tests/fixtures/canary-scenarios/canary-reload.yml"),
    "utf8",
  );
  const bundle = b64([
    { name: "http/", type: "5" },
    { name: "http/canary-reload.yml", content: yaml },
  ]);
  const tmpRoot = mkTemp("holdout-bundle-tmpdir-");
  const reportMd = path.join(mkTemp("holdout-bundle-report-"), "comment.md");

  const result = await runCli(
    ["run", "--target", target, "--report-md", reportMd, "--scenarios-subdir", "http"],
    { HOLDOUT_SCENARIOS_B64: bundle, TMPDIR: tmpRoot, PORT: "3853" },
  );

  const comment = fs.readFileSync(reportMd, "utf8");
  const combined = `${result.stdout}\n${result.stderr}\n${comment}`;
  assert.notEqual(result.code, 0);
  assert.match(combined, /canary-created-item-survives-reload/);
  assert.match(combined, /created an item, reloaded, item is missing/);

  const leaks = containsLeak(combined, [
    bundle,
    yaml.trim(),
    "CANARY_ASSERT_VALUE_aa22",
    "CANARY_YAML_COMMENT_zz91holdout",
    ...yamlLeakNeedles(yaml, [
      "canary-created-item-survives-reload",
      "created an item, reloaded, item is missing",
    ]),
  ]);
  assert.deepEqual(leaks, [], `leaked substrings: ${leaks.join(" | ")}`);
  assert.deepEqual(
    fs.readdirSync(tmpRoot).filter((name) => name.startsWith("holdout-scenarios-")),
    [],
  );
});

test("comment command skips cleanly when there is no pull request context", async () => {
  const dir = mkTemp("holdout-comment-skip-");
  const report = path.join(dir, "report.md");
  fs.writeFileSync(report, "<!-- holdout-verify-report -->\n## Holdout Verify\n");
  const result = await runCli(["comment", "--report-md", report], {
    GITHUB_TOKEN: "",
    GH_TOKEN: "",
    GITHUB_EVENT_PATH: "",
    HOLDOUT_PR_NUMBER: "",
  });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /skipping PR comment/);
});

test("comment key produces a distinct sticky marker per target", async () => {
  const { formatPrComment, markerFromBody, COMMENT_MARKER } = await import("../src/report.ts");
  const corpus = { secrets: [], paths: [], yamlSources: [], assertionStrings: [] };
  const report = { passed: true, outcomes: [] };
  const keyed = formatPrComment(report, corpus, "HTTP");
  assert.match(keyed, /<!-- holdout-verify-report:http -->/);
  assert.match(keyed, /## Holdout Verify \(http\)/);
  assert.equal(markerFromBody(keyed), "<!-- holdout-verify-report:http -->");
  assert.equal(markerFromBody(formatPrComment(report, corpus)), COMMENT_MARKER);
});
