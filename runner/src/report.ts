import { redactText, type RedactCorpus } from "./redact.js";
import type { RunReport, ScenarioOutcome } from "./types.js";

export const COMMENT_MARKER = "<!-- holdout-verify-report -->";

export function defaultObservableFailure(outcomeHint?: string): string {
  return outcomeHint || "scenario failed an observable check";
}

export function formatCliReport(report: RunReport, corpus: RedactCorpus): string {
  const lines: string[] = ["Holdout Verify"];
  if (report.tamper?.flagged && !report.tamper.approved) {
    lines.push("FAIL  config-tamper — holdout boot or workflow config changed without maintainer approval");
  }
  for (const outcome of report.outcomes) {
    if (outcome.passed) {
      lines.push(`PASS  ${outcome.name}`);
    } else {
      lines.push(`FAIL  ${outcome.name} — ${outcome.observable}`);
    }
    for (const artifact of outcome.artifacts ?? []) {
      lines.push(`  artifact  ${artifact}`);
    }
  }
  const failed = report.outcomes.filter((o) => !o.passed).length + (report.tamper?.flagged && !report.tamper.approved ? 1 : 0);
  const total = report.outcomes.length;
  lines.push("");
  lines.push(
    failed === 0
      ? `${total} scenario${total === 1 ? "" : "s"} passed`
      : `${failed} check${failed === 1 ? "" : "s"} failed`,
  );
  return redactText(lines.join("\n"), corpus);
}

export function sanitizeCommentKey(key?: string): string {
  return (key || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
}

export function commentMarker(key?: string): string {
  const safe = sanitizeCommentKey(key);
  return safe ? "<!-- holdout-verify-report:" + safe + " -->" : COMMENT_MARKER;
}

export function markerFromBody(body: string): string {
  const match = body.match(/<!-- holdout-verify-report(?::[a-z0-9-]+)? -->/);
  return match ? match[0] : COMMENT_MARKER;
}

export function formatPrComment(report: RunReport, corpus: RedactCorpus, key?: string): string {
  const status = report.passed ? "Passed" : "Failed";
  const rows = report.outcomes.map((outcome) => {
    const result = outcome.passed ? "PASS" : "FAIL";
    const observable = outcome.passed ? "—" : outcome.observable;
    const artifacts = (outcome.artifacts ?? []).map((name) => escapeCell(name)).join(", ");
    const detail = artifacts ? `${observable} (${artifacts})` : observable;
    return `| ${escapeCell(outcome.name)} | ${result} | ${escapeCell(detail)} |`;
  });
  if (report.tamper?.flagged && !report.tamper.approved) {
    rows.unshift(
      "| config-tamper | FAIL | holdout boot or workflow config changed without maintainer approval |",
    );
  }

  const md = [
    commentMarker(key),
    sanitizeCommentKey(key) ? "## Holdout Verify (" + sanitizeCommentKey(key) + ")" : "## Holdout Verify",
    "",
    `**Status:** ${status}`,
    "",
    "| Scenario | Result | Observable |",
    "| --- | --- | --- |",
    ...rows,
    "",
    "_Only observable pass/fail results are shown. Scenario source stays hidden._",
    "",
  ].join("\n");
  return redactText(md, corpus);
}

export function summarizeOutcome(name: string, passed: boolean, observable?: string): ScenarioOutcome {
  return {
    name,
    passed,
    observable: passed ? "" : observable || defaultObservableFailure(),
  };
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}
