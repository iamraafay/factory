import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { interpolateValue } from "../interpolate.js";
import type {
  BrowserResult,
  BrowserSessionHandle,
  BrowserStep,
  BrowserWaitState,
  Executor,
  ExecutorContext,
  Step,
} from "../types.js";

const WAIT_STATES = new Set<BrowserWaitState>(["attached", "detached", "visible", "hidden"]);

interface SharedBrowser {
  browser: Browser;
}

interface ScenarioSession extends BrowserSessionHandle {
  context: BrowserContext;
  page: Page;
}

export async function launchSharedBrowser(): Promise<SharedBrowser> {
  const browser = await chromium.launch({ headless: true });
  return { browser };
}

export async function closeSharedBrowser(shared: SharedBrowser | undefined): Promise<void> {
  if (!shared) return;
  await shared.browser.close().catch(() => undefined);
}

export async function openScenarioSession(shared: SharedBrowser): Promise<ScenarioSession> {
  const context = await shared.browser.newContext();
  const page = await context.newPage();
  return { kind: "browser-session", context, page };
}

export async function closeScenarioSession(session: BrowserSessionHandle | undefined): Promise<void> {
  const live = asSession(session);
  if (!live) return;
  await live.context.close().catch(() => undefined);
}

export function sanitizeArtifactFileName(
  scenarioName: string,
  stepIndex: number,
  kind: "shot" | "failure" = "shot",
): string {
  const safe =
    scenarioName
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "scenario";
  const suffix = kind === "failure" ? "-failure" : "";
  return `${safe}-step-${stepIndex}${suffix}.png`;
}

export async function captureFailureScreenshot(
  session: BrowserSessionHandle | undefined,
  artifactsDir: string | undefined,
  scenarioName: string,
  stepIndex: number,
): Promise<string | undefined> {
  const live = asSession(session);
  if (!live || !artifactsDir) return undefined;
  return writeScreenshot(live.page, artifactsDir, scenarioName, stepIndex, false, "failure");
}

export const browserExecutor: Executor = {
  type: "browser",
  async run(step: Step, ctx: ExecutorContext): Promise<BrowserResult> {
    if (!step.browser) {
      throw new Error("Browser executor received a non-browser step");
    }
    const session = asSession(ctx.browserSession);
    if (!session) {
      throw new Error("Browser session is unavailable");
    }

    const spec = interpolateValue(step.browser, ctx.vars);
    const timeout = stepTimeout(spec.timeout_ms, ctx.timeoutMs);
    const page = session.page;
    page.setDefaultTimeout(timeout);

    await runAction(page, spec, ctx.baseUrl, timeout);

    const text = await readText(page, spec.selector);
    const visible = spec.selector ? await page.locator(spec.selector).first().isVisible().catch(() => false) : true;
    let screenshot = false;
    let screenshotPath: string | undefined;
    if (spec.action === "screenshot") {
      screenshotPath = await writeScreenshot(
        page,
        ctx.artifactsDir,
        ctx.scenarioName || "scenario",
        ctx.stepIndex ?? 0,
        Boolean(spec.full_page),
        "shot",
      );
      screenshot = true;
    }

    if (spec.extract) {
      for (const [name, expr] of Object.entries(spec.extract)) {
        ctx.vars[name] = await extractValue(page, spec, expr, text);
      }
    }

    return {
      kind: "browser",
      text,
      screenshot,
      screenshotPath,
      url: page.url(),
      title: await page.title(),
      visible,
    };
  },
};

async function runAction(page: Page, spec: BrowserStep, baseUrl: string, timeout: number): Promise<void> {
  if (spec.action === "goto") {
    await page.goto(resolveUrl(baseUrl, spec.url || "/"), { timeout, waitUntil: "domcontentloaded" });
    return;
  }
  if (spec.action === "click") {
    if (!spec.selector) throw new Error("Browser click step is missing selector");
    await page.click(spec.selector, { timeout });
    return;
  }
  if (spec.action === "fill") {
    if (!spec.selector) throw new Error("Browser fill step is missing selector");
    await page.fill(spec.selector, spec.value ?? "", { timeout });
    return;
  }
  if (spec.action === "wait_for") {
    await waitFor(page, spec, timeout);
    return;
  }
  if (spec.action === "text" || spec.action === "screenshot") {
    return;
  }
  throw new Error("Browser step has an unsupported action");
}

async function waitFor(page: Page, spec: BrowserStep, timeout: number): Promise<void> {
  const state = spec.state && WAIT_STATES.has(spec.state) ? spec.state : "visible";
  if (spec.selector) {
    await page.waitForSelector(spec.selector, { timeout, state });
    if (spec.text) {
      await page.locator(spec.selector).filter({ hasText: spec.text }).first().waitFor({ timeout, state: "visible" });
    }
    return;
  }
  if (spec.text) {
    await page.getByText(spec.text).first().waitFor({ timeout, state: "visible" });
    return;
  }
  throw new Error("Browser wait_for step needs a selector or text");
}

async function readText(page: Page, selector?: string): Promise<string> {
  const value = selector ? await page.textContent(selector).catch(() => "") : await page.textContent("body");
  return value ?? "";
}

async function extractValue(
  page: Page,
  spec: BrowserStep,
  expr: string,
  text: string,
): Promise<string> {
  if (expr === "text") return text;
  if (expr === "url") return page.url();
  if (expr === "title") return page.title();
  const attr = attributeName(expr, spec.value);
  if (attr) {
    if (!spec.selector) return "";
    return (await page.getAttribute(spec.selector, attr)) ?? "";
  }
  return "";
}

function attributeName(expr: string, fallback?: string): string | undefined {
  if (expr.startsWith("attr:")) return expr.slice(5);
  if (expr.startsWith("attribute:")) return expr.slice(10);
  if (expr === "attribute") return fallback;
  return undefined;
}

async function writeScreenshot(
  page: Page,
  artifactsDir: string | undefined,
  scenarioName: string,
  stepIndex: number,
  fullPage: boolean,
  kind: "shot" | "failure",
): Promise<string | undefined> {
  const buffer = await page.screenshot({ fullPage });
  if (!artifactsDir) return undefined;
  fs.mkdirSync(artifactsDir, { recursive: true });
  const fileName = sanitizeArtifactFileName(scenarioName, stepIndex, kind);
  const dest = path.join(artifactsDir, fileName);
  fs.writeFileSync(dest, buffer);
  return fileName;
}

function resolveUrl(baseUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const base = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const suffix = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${suffix}`;
}

function stepTimeout(stepTimeoutMs: number | undefined, fallback: number): number {
  return typeof stepTimeoutMs === "number" && stepTimeoutMs > 0 ? stepTimeoutMs : fallback;
}

function asSession(session: BrowserSessionHandle | undefined): ScenarioSession | undefined {
  if (!session || session.kind !== "browser-session") return undefined;
  return session as ScenarioSession;
}
