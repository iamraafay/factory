import fs from "node:fs";
import { markerFromBody } from "./report.js";

export interface GithubContext {
  token: string;
  repo: string;
  prNumber: number;
  apiBase: string;
}

export function loadGithubContext(): GithubContext | null {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const apiBase = process.env.GITHUB_API_URL || "https://api.github.com";
  const prNumber = readPrNumber();
  if (!token || !repo || !prNumber) {
    return null;
  }
  return { token, repo, prNumber, apiBase };
}

export async function upsertStickyComment(ctx: GithubContext, body: string): Promise<void> {
  const comments = await githubJson<Array<{ id: number; body?: string }>>(
    ctx,
    "GET",
    `/repos/${ctx.repo}/issues/${ctx.prNumber}/comments?per_page=100`,
  );
  const marker = markerFromBody(body);
  const existing = comments.find((comment) => (comment.body || "").includes(marker));
  if (existing) {
    await githubJson(ctx, "PATCH", `/repos/${ctx.repo}/issues/comments/${existing.id}`, { body });
    return;
  }
  await githubJson(ctx, "POST", `/repos/${ctx.repo}/issues/${ctx.prNumber}/comments`, { body });
}

export async function maintainerApprovedConfigChange(ctx: GithubContext): Promise<boolean> {
  if (process.env.HOLDOUT_CONFIG_APPROVED === "true") {
    return true;
  }
  try {
    const reviews = await githubJson<Array<{ state: string; user?: { login?: string } }>>(
      ctx,
      "GET",
      `/repos/${ctx.repo}/pulls/${ctx.prNumber}/reviews?per_page=100`,
    );
    if (reviews.some((review) => review.state === "APPROVED")) {
      return true;
    }
    const labels = await githubJson<Array<{ name: string }>>(
      ctx,
      "GET",
      `/repos/${ctx.repo}/issues/${ctx.prNumber}/labels`,
    );
    return labels.some((label) => label.name === "holdout-config-approved");
  } catch {
    return false;
  }
}

function readPrNumber(): number | null {
  if (process.env.HOLDOUT_PR_NUMBER) {
    return Number(process.env.HOLDOUT_PR_NUMBER);
  }
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath || !fs.existsSync(eventPath)) {
    return null;
  }
  try {
    const event = JSON.parse(fs.readFileSync(eventPath, "utf8")) as {
      pull_request?: { number?: number };
      number?: number;
    };
    return event.pull_request?.number ?? event.number ?? null;
  } catch {
    return null;
  }
}

async function githubJson<T>(
  ctx: GithubContext,
  method: string,
  pathname: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${ctx.apiBase}${pathname}`, {
    method,
    headers: {
      authorization: `Bearer ${ctx.token}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "holdout-verify-runner",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`GitHub API request failed (${res.status})`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}
