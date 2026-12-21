import { interpolateString, interpolateValue } from "../interpolate.js";
import { getJsonPath, stringifyExtracted } from "../jsonpath.js";
import type { Executor, ExecutorContext, HttpResult, Step } from "../types.js";

export const httpExecutor: Executor = {
  type: "http",
  async run(step: Step, ctx: ExecutorContext): Promise<HttpResult> {
    if (!step.http) {
      throw new Error("HTTP executor received a non-HTTP step");
    }
    const spec = interpolateValue(step.http, ctx.vars);
    const method = (spec.method || "GET").toUpperCase();
    const url = resolveUrl(ctx.baseUrl, interpolateString(spec.path, ctx.vars));
    const headers: Record<string, string> = { ...(spec.headers ?? {}) };
    let body: string | undefined;
    if (spec.json !== undefined) {
      headers["content-type"] = headers["content-type"] || "application/json";
      body = JSON.stringify(spec.json);
    } else if (spec.body !== undefined) {
      body = spec.body;
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(ctx.timeoutMs),
    });
    const bodyText = await res.text();
    let json: unknown = undefined;
    try {
      json = bodyText ? JSON.parse(bodyText) : undefined;
    } catch {
      json = undefined;
    }
    const headerObj: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headerObj[key] = value;
    });

    if (spec.extract) {
      for (const [name, expr] of Object.entries(spec.extract)) {
        const source = expr.startsWith("header.")
          ? headerObj[expr.slice(7).toLowerCase()]
          : getJsonPath(json ?? bodyText, expr);
        ctx.vars[name] = stringifyExtracted(source);
      }
    }

    return {
      kind: "http",
      status: res.status,
      bodyText,
      json,
      headers: headerObj,
    };
  },
};

function resolveUrl(baseUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const base = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const suffix = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${suffix}`;
}
