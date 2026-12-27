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

/** Public bucket names are maintainer config labels; keep them to a safe character set anyway. */
function safeBucket(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 60);
}

function countLine(report: IosRunReport): string {
  const passed = report.outcomes.filter((o) => o.passed).length;
  const failed = report.outcomes.length - passed;
  return `${passed} passed, ${failed} failed (${report.outcomes.length} scenario${report.outcomes.length === 1 ? "" : "s"} run)`;
}

/**
 * Lines describing run mode, feature buckets, fallback reason, and counts.
 * Empty when no --changed-only/--full flag was passed (v0.2.0 output unchanged),
 * unless gate checks ran.
 */
export function selectionLines(report: IosRunReport, style: "cli" | "md"): string[] {
  const sel = report.selection;
  const lines: string[] = [];
  const label = (k: string, v: string) => (style === "md" ? `**${k}:** ${v}` : `${k}: ${v}`);
  if (sel && sel.requested !== "default") {
    if (sel.mode === "selective") {
      lines.push(label("Run mode", "selective (--changed-only)"));
      lines.push(label("Feature buckets", sel.buckets.map(safeBucket).join(", ") || "none"));
      if (sel.selectedCount !== undefined && sel.totalCount !== undefined) {
        lines.push(label("Scenarios selected", `${sel.selectedCount} of ${sel.totalCount}`));
      }
    } else if (sel.mode === "fallback") {
      lines.push(label("Run mode", "full"));
      lines.push(`selective run fell back to full: ${sel.fallbackReason ?? "unavailable"}`);
    } else {
      lines.push(label("Run mode", "full"));
    }
    lines.push(label("Results", countLine(report)));
    if (sel.fullRunNeeded) {
      lines.push(label("Full run needed", `${sel.fullRunNeeded}, so other features may be affected`));
    }
    if (sel.mode === "selective") {
      lines.push(
        style === "md"
          ? "_A selective run doesn't replace a full run before a release._"
          : "A selective run doesn't replace a full run before a release.",
      );
    }
  }
  for (const check of report.checks ?? []) {
    const result = check.passed ? "PASS" : "FAIL";
    lines.push(style === "md" ? `**${check.name}:** ${result}${check.passed ? "" : " — " + check.observable}` : `${result}  ${check.name}${check.passed ? "" : " — " + check.observable}`);
  }
  return lines;
}

export function formatCliReport(report: IosRunReport, corpus: RedactCorpus): string {
  const lines: string[] = ["Holdout Verify (iOS)"];
  if (report.simulator) {
    lines.push(`Simulator: ${report.simulator}`);
  }
  lines.push(...selectionLines(report, "cli"));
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
    (report.tamper?.flagged && !report.tamper.approved ? 1 : 0) +
    (report.checks ?? []).filter((c) => !c.passed).length;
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
  const extra = selectionLines(report, "md");
  const md = [
    commentMarker(safeKey),
    `## Holdout Verify (${safeKey})`,
    "",
    `**Status:** ${status}`,
    ...(report.simulator ? [`**Simulator:** ${report.simulator}`] : []),
    ...extra,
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
