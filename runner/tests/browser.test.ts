import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { test } from "node:test";
import { evaluateExpectation } from "../src/assert.ts";
import {
  closeScenarioSession,
  closeSharedBrowser,
  launchSharedBrowser,
  openScenarioSession,
  sanitizeArtifactFileName,
} from "../src/executors/browser.ts";
import { parseScenarioDoc } from "../src/parse.ts";
import { containsLeak, yamlLeakNeedles } from "../src/redact.ts";
import { runHoldout } from "../src/run.ts";
import type { BrowserResult } from "../src/types.ts";
import { mkTemp, runCli } from "./helpers.ts";

const FIXTURE = `import http from "node:http";
const port = Number(process.env.PORT || 3870);
const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname === "/health") { res.writeHead(200); res.end("ok"); return; }
  if (req.method === "POST" && url.pathname === "/login") {
    let body = "";
    req.on("data", (c) => body += c);
    req.on("end", () => {
      const name = new URLSearchParams(body).get("name") || "";
      res.writeHead(302, { "Set-Cookie": "holdout_session=" + encodeURIComponent(name) + "; Path=/", Location: "/welcome" });
      res.end();
    });
    return;
  }
  const cookie = Object.fromEntries((req.headers.cookie || "").split(";").map((p) => p.trim().split("=")).filter((p) => p[0]));
  const session = cookie.holdout_session ? decodeURIComponent(cookie.holdout_session) : "";
  if (url.pathname === "/welcome") {
    if (!session) { res.writeHead(403); res.end("login required"); return; }
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html><head><title>Welcome</title></head><body><h1 id=\\"welcome\\">Hello " + session + "</h1><a id=\\"next\\" href=\\"/done\\">Continue</a><div id=\\"hidden\\" hidden>secret</div></body></html>");
    return;
  }
  if (url.pathname === "/done") {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(session ? "<html><body><p id=\\"done\\">Done " + session + "</p></body></html>" : "<html><body><p id=\\"guest\\">logged out</p></body></html>");
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end("<html><body><form method=\\"POST\\" action=\\"/login\\"><input id=\\"name\\" name=\\"name\\"><button type=\\"submit\\">Go</button></form></body></html>");
});
server.listen(port, "127.0.0.1");
`;

test("parses browser actions, wait_for, extract, timeout, and expectations", () => {
  const scenario = parseScenarioDoc(
    {
      name: "login-form-reaches-welcome",
      target: "browser",
      steps: [
        { id: "open", browser: { action: "goto", url: "/" } },
        { id: "fill", browser: { action: "fill", selector: "#name", value: "Ada", timeout_ms: 1500 } },
        { id: "wait", browser: { action: "wait_for", selector: "#welcome", state: "visible", text: "Hello" } },
        { id: "shot", browser: { action: "screenshot", full_page: true, extract: { href: "attr:href", title: "title" } } },
      ],
      expect: [{ step: "wait", dom_text: "Hello", url_contains: "/welcome", visible: true }, { step: "shot", screenshot: true }],
    },
    "/hidden/login.yml",
    "name: login-form-reaches-welcome\n",
  );
  assert.equal(scenario.steps[1]?.browser?.timeout_ms, 1500);
  assert.equal(scenario.steps[2]?.browser?.state, "visible");
  assert.equal(scenario.steps[3]?.browser?.full_page, true);
  assert.equal(scenario.expect[0]?.url_contains, "/welcome");
  assert.equal(scenario.expect[0]?.visible, true);
});

test("rejects unknown browser actions and wait states", () => {
  assert.throws(() =>
    parseScenarioDoc(
      { name: "bad", target: "browser", steps: [{ browser: { action: "hover" } }], expect: [{ visible: true }] },
      "bad.yml",
      "",
    ),
  );
  assert.throws(() =>
    parseScenarioDoc(
      { name: "bad", target: "browser", steps: [{ browser: { action: "wait_for", selector: "#x", state: "spinning" } }], expect: [{ visible: true }] },
      "bad.yml",
      "",
    ),
  );
});

test("evaluates browser dom_text, url_contains, visible, and screenshot expectations", () => {
  const result: BrowserResult = {
    kind: "browser",
    text: "Hello Ada",
    url: "http://127.0.0.1/welcome",
    visible: true,
    screenshot: true,
  };
  const vars = {};
  const names = new Map<string, number>();
  assert.equal(evaluateExpectation({ dom_text: "Hello" }, [result], names, vars), true);
  assert.equal(evaluateExpectation({ url_contains: "/welcome" }, [result], names, vars), true);
  assert.equal(evaluateExpectation({ visible: true }, [result], names, vars), true);
  assert.equal(evaluateExpectation({ visible: false }, [result], names, vars), false);
  assert.equal(evaluateExpectation({ screenshot: true }, [result], names, vars), true);
  assert.equal(evaluateExpectation({ url_contains: "/missing" }, [result], names, vars), false);
});

test("sanitizes screenshot artifact names without scenario source paths", () => {
  const name = sanitizeArtifactFileName("../secret/holdout/login flow.yml", 4, "failure");
  assert.equal(name.includes("/"), false);
  assert.equal(name.includes("\\"), false);
  assert.match(name, /step-4-failure\.png$/);
  assert.equal(name.includes("secret/holdout"), false);
});

test("isolates cookies per scenario and closes contexts cleanly", async () => {
  const shared = await launchSharedBrowser();
  const first = await openScenarioSession(shared);
  const second = await openScenarioSession(shared);
  try {
    await first.page.goto("data:text/html,<p id=a>one</p>");
    await first.context.addCookies([{ name: "holdout_session", value: "Ada", url: "http://127.0.0.1/" }]);
    const firstCookies = await first.context.cookies("http://127.0.0.1/");
    const secondCookies = await second.context.cookies("http://127.0.0.1/");
    assert.equal(firstCookies.some((c) => c.value === "Ada"), true);
    assert.equal(secondCookies.length, 0);
  } finally {
    await closeScenarioSession(first);
    await closeScenarioSession(second);
    await closeSharedBrowser(shared);
  }
  assert.equal(first.page.isClosed(), true);
  assert.equal(second.page.isClosed(), true);
});

test("runs a real Chromium login flow with persistence, assertions, and screenshots", async () => {
  const env = await startFixture();
  const artifactsDir = mkTemp("holdout-browser-artifacts-");
  const result = await runHoldout({
    target: env.target,
    scenarios: env.passDir,
    artifactsDir,
  });
  assert.equal(result.exitCode, 0, result.cliText);
  assert.match(result.cliText, /PASS\s+login-form-reaches-welcome/);
  assert.match(result.cliText, /PASS\s+fresh-context-has-no-cookie/);
  const shot = path.join(artifactsDir, "login-form-reaches-welcome-step-7.png");
  assert.equal(fs.existsSync(shot), true);
  assert.ok(fs.statSync(shot).size > 0);
});

test("captures a failure screenshot and redacts scenario source from reports", async () => {
  const env = await startFixture();
  const artifactsDir = mkTemp("holdout-browser-fail-");
  const reportMd = path.join(mkTemp("holdout-browser-report-"), "comment.md");
  const scenarioPath = path.join(env.failDir, "canary-browser.yml");
  const yaml = fs.readFileSync(scenarioPath, "utf8");
  const result = await runCli([
    "run",
    "--target",
    env.target,
    "--scenarios",
    env.failDir,
    "--artifacts-dir",
    artifactsDir,
    "--report-md",
    reportMd,
  ]);
  const comment = fs.readFileSync(reportMd, "utf8");
  const combined = `${result.stdout}\n${result.stderr}\n${comment}`;
  assert.notEqual(result.code, 0);
  assert.match(result.stdout, /FAIL\s+canary-browser-login/);
  assert.match(combined, /welcome page is missing/);
  const files = fs.readdirSync(artifactsDir);
  assert.ok(files.some((file) => file.endsWith("-failure.png")));
  for (const file of files) {
    assert.equal(file.includes(env.failDir), false);
    assert.equal(file.includes("canary-browser.yml"), false);
  }
  const leaks = containsLeak(combined, [
    env.failDir,
    scenarioPath,
    "CANARY_BROWSER_YAML_zz91",
    "CANARY_BROWSER_ASSERT_aa22",
    yaml.trim(),
    ...yamlLeakNeedles(yaml, ["canary-browser-login", "welcome page is missing"]),
  ]);
  assert.deepEqual(leaks, [], `leaked substrings: ${leaks.join(" | ")}`);
});

test("times out a missing selector and still finishes the run", async () => {
  const env = await startFixture();
  const dir = mkTemp("holdout-browser-timeout-");
  fs.writeFileSync(
    path.join(dir, "timeout.yml"),
    `name: missing-selector-times-out
target: browser
observable_failure: "expected control never appeared"
steps:
  - browser:
      action: goto
      url: /
  - browser:
      action: wait_for
      selector: "#never-there"
      timeout_ms: 400
expect:
  - visible: true
`,
  );
  const started = Date.now();
  const result = await runHoldout({ target: env.target, scenarios: dir });
  assert.equal(result.exitCode, 1);
  assert.match(result.cliText, /FAIL\s+missing-selector-times-out/);
  assert.ok(Date.now() - started < 15_000);
});

async function startFixture(): Promise<{ target: string; passDir: string; failDir: string }> {
  const port = await freePort();
  const target = mkTemp("holdout-browser-target-");
  fs.writeFileSync(path.join(target, "server.js"), FIXTURE);
  fs.writeFileSync(
    path.join(target, "holdout.config.yml"),
    `boot:\n  cmd: node server.js\n  timeout: 10\n  port: ${port}\n  healthcheck: http://127.0.0.1:${port}/health\n  env:\n    PORT: "${port}"\n`,
  );
  const passDir = mkTemp("holdout-browser-pass-");
  fs.writeFileSync(path.join(passDir, "01-login.yml"), passScenario());
  fs.writeFileSync(path.join(passDir, "02-guest.yml"), guestScenario());
  const failDir = mkTemp("holdout-browser-fail-src-");
  fs.writeFileSync(path.join(failDir, "canary-browser.yml"), failScenario());
  return { target, passDir, failDir };
}

function passScenario(): string {
  return `name: login-form-reaches-welcome
target: browser
observable_failure: "submitted the login form, welcome page is missing"
steps:
  - id: open
    browser: { action: goto, url: / }
  - id: fill
    browser: { action: fill, selector: "#name", value: "Ada Lovelace" }
  - id: submit
    browser: { action: click, selector: "button[type=submit]" }
  - id: wait
    browser: { action: wait_for, selector: "#welcome", state: visible }
  - id: heading
    browser:
      action: text
      selector: "#welcome"
      extract: { title: title, landed: url, href: "attr:href" }
  - id: hidden
    browser: { action: text, selector: "#hidden" }
  - id: next
    browser: { action: click, selector: "#next" }
  - id: shot
    browser: { action: screenshot, full_page: true }
expect:
  - step: heading
    dom_text: "Hello Ada Lovelace"
    url_contains: /welcome
    visible: true
  - step: hidden
    visible: false
  - step: shot
    screenshot: true
    url_contains: /done
`;
}

function guestScenario(): string {
  return `name: fresh-context-has-no-cookie
target: browser
observable_failure: "second scenario inherited a previous login cookie"
steps:
  - browser: { action: goto, url: /done }
  - browser: { action: text, selector: "#guest" }
expect:
  - dom_text: "logged out"
    url_contains: /done
`;
}

function failScenario(): string {
  return `# CANARY_BROWSER_YAML_zz91
name: canary-browser-login
target: browser
observable_failure: "welcome page is missing"
steps:
  - browser: { action: goto, url: / }
  - browser: { action: fill, selector: "#name", value: "Ada" }
  - browser: { action: click, selector: "button[type=submit]" }
  - browser: { action: wait_for, selector: "#welcome" }
  - browser: { action: text, selector: "#welcome" }
expect:
  - dom_text: "CANARY_BROWSER_ASSERT_aa22"
`;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on("error", reject);
  });
}
