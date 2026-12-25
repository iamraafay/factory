#!/usr/bin/env node
// Checks that one version is used everywhere, and that the skill works on its own once installed.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const skillDir = path.join(root, "skills", "factory");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const problems = [];

const { version } = JSON.parse(read("package.json"));
const expectVersion = (where, found) => {
  if (found !== version) problems.push(`${where}: version is ${found}, expected ${version}`);
};

for (const dir of ["runner", "runner-ios"]) {
  expectVersion(`${dir}/package.json`, JSON.parse(read(`${dir}/package.json`)).version);
  const lock = JSON.parse(read(`${dir}/package-lock.json`));
  expectVersion(`${dir}/package-lock.json`, lock.version);
  expectVersion(`${dir}/package-lock.json (root package)`, lock.packages[""].version);
}
expectVersion("skills/factory/SKILL.md", read("skills/factory/SKILL.md").match(/^ {2}version: "(.+)"$/m)?.[1]);

// Browser tests need the Chromium build that matches the runner's Playwright.
const playwright = JSON.parse(read("runner/package-lock.json")).packages["node_modules/playwright"].version;
const documented = read("skills/factory/test-runners.md").match(/playwright@(\S+)/)?.[1];
if (documented !== playwright) {
  problems.push(`skills/factory/test-runners.md: playwright is ${documented}, expected ${playwright}`);
}

const tracked = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.md"], {
  cwd: root,
  encoding: "utf8",
});
const pinned = /iamraafay\/factory(?:\/[\w-]+)?@([\w.-]+)|iamraafay\/factory\/blob\/([\w.-]+)|--branch (\S+) https:\/\/github\.com\/iamraafay\/factory/g;

for (const file of tracked.split("\n").filter((name) => name && fs.existsSync(path.join(root, name)))) {
  const text = read(file);
  for (const match of text.matchAll(pinned)) {
    if (match[2] === "main" && !isInside(skillDir, path.join(root, file))) continue; // a plain link to the latest page
    expectVersion(`${file} ("${match[0]}")`, (match[1] ?? match[2] ?? match[3]).replace(/^v/, ""));
  }
  for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/i.test(link)) continue;
    const [target, anchor] = link.split("#");
    const source = path.join(root, file);
    const resolved = target ? path.resolve(path.dirname(source), target) : source;
    if (!fs.existsSync(resolved)) {
      problems.push(`${file}: broken link ${link}`);
      continue;
    }
    if (anchor && !headingAnchors(resolved).has(anchor)) problems.push(`${file}: no heading for ${link}`);
    if (isInside(skillDir, source) && !isInside(skillDir, resolved)) {
      problems.push(`${file}: ${link} points outside the skill, so it breaks once installed`);
    }
  }
}

function headingAnchors(file) {
  const headings = fs.readFileSync(file, "utf8").matchAll(/^#+ (.+)$/gm);
  return new Set([...headings].map(([, text]) => text.toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s/g, "-")));
}

function isInside(dir, file) {
  const relative = path.relative(dir, file);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Release check passed: v${version}`);
