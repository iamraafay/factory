import { redactText, type RedactCorpus } from "./redact.js";
import type { IosRunReport } from "./types.js";

export const COMMENT_MARKER = "<!-- holdout-verify-report:ios -->";

export function sanitizeCommentKey(key?: string): string {
  return (key || "ios").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || "ios";
}

export function commentMarker(key?: string): string {
  return `<!-- holdout-verify-report:${sanitizeCommentKey(key)} -->`;
}

export function markerFromBody(body: string): string {
  const match = body.match(/<!-- holdout-verify-report(?::[a-z0-9-]+)? -->/);
  return match ? match[0] : COMMENT_MARKER;
}

export function formatCliReport(report: IosRunReport, corpus: RedactCorpus): string {
  const lines: string[] = ["Holdout Verify (iOS)"];
  if (report.simulator) {
    lines.push(`Simulator: ${report.simulator}`);
  }
  if (report.tamper?.flagged && !report.tamper.approved) {
    lines.push("FAIL  config-tamper — iOS holdout config or workflow changed without maintainer approval");
  }
  for (const outcome of report.outcomes) {
    if (outcome.passed) {
      lines.push(`PASS  ${outcome.name}`);
    } else {
      lines.push(`FAIL  ${outcome.name} — ${outcome.observable}`);
    }
  }
  const failed =
    report.outcomes.filter((o) => !o.passed).length +
    (report.tamper?.flagged && !report.tamper.approved ? 1 : 0);
  const total = report.outcomes.length;
  lines.push("");
  lines.push(
    failed === 0
      ? `${total} scenario${total === 1 ? "" : "s"} passed`
      : `${failed} check${failed === 1 ? "" : "s"} failed`,
  );
  return redactText(lines.join("\n"), corpus);
}

export function formatPrComment(report: IosRunReport, corpus: RedactCorpus, key?: string): string {
  const status = report.passed ? "Passed" : "Failed";
  const rows = report.outcomes.map((outcome) => {
    const result = outcome.passed ? "PASS" : "FAIL";
    const observable = outcome.passed ? "—" : outcome.observable;
    return `| ${escapeCell(outcome.name)} | ${result} | ${escapeCell(observable)} |`;
  });
  if (report.tamper?.flagged && !report.tamper.approved) {
    rows.unshift(
      "| config-tamper | FAIL | iOS holdout config or workflow changed without maintainer approval |",
    );
  }

  const safeKey = sanitizeCommentKey(key);
  const md = [
    commentMarker(safeKey),
    `## Holdout Verify (${safeKey})`,
    "",
    `**Status:** ${status}`,
    ...(report.simulator ? [`**Simulator:** ${report.simulator}`] : []),
    "",
    "| Scenario | Result | Observable |",
    "| --- | --- | --- |",
    ...rows,
    "",
    "_Only observable pass/fail results are shown. Hidden XCUITest source stays isolated and redacted._",
    "",
  ].join("\n");
  return redactText(md, corpus);
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}
