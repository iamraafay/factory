import { interpolateValue } from "../interpolate.js";
import type { BrowserResult, Executor, ExecutorContext, Step } from "../types.js";

/**
 * Optional browser executor. Uses Playwright only when it is already installed.
 * v0.1 does not download browser binaries.
 */
export const browserExecutor: Executor = {
  type: "browser",
  async run(step: Step, ctx: ExecutorContext): Promise<BrowserResult> {
    if (!step.browser) {
      throw new Error("Browser executor received a non-browser step");
    }
    const playwright = await loadPlaywright();
    if (!playwright) {
      throw new Error("Browser executor is unavailable");
    }

    const spec = interpolateValue(step.browser, ctx.vars);
    const browser = await playwright.chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      if (spec.action === "goto" || spec.url) {
        const url = spec.url?.startsWith("http") ? spec.url : `${ctx.baseUrl}${spec.url || "/"}`;
        await page.goto(url, { timeout: ctx.timeoutMs });
      }
      if (spec.action === "click" && spec.selector) {
        await page.click(spec.selector, { timeout: ctx.timeoutMs });
      }
      if (spec.action === "fill" && spec.selector) {
        await page.fill(spec.selector, spec.value ?? "", { timeout: ctx.timeoutMs });
      }
      const text = spec.selector ? await page.textContent(spec.selector) : await page.textContent("body");
      let screenshot = false;
      if (spec.action === "screenshot") {
        await page.screenshot();
        screenshot = true;
      }
      if (spec.extract) {
        for (const [name, expr] of Object.entries(spec.extract)) {
          if (expr === "text") ctx.vars[name] = text ?? "";
          if (expr === "url") ctx.vars[name] = page.url();
        }
      }
      return { kind: "browser", text: text ?? "", screenshot, url: page.url() };
    } finally {
      await browser.close();
    }
  },
};

async function loadPlaywright(): Promise<any | null> {
  try {
    const importer = new Function("specifier", "return import(specifier)") as (
      specifier: string,
    ) => Promise<any>;
    return await importer("playwright");
  } catch {
    return null;
  }
}
