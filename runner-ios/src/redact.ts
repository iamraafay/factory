import fs from "node:fs";
import path from "node:path";

const REDACTED = "[redacted]";

export interface RedactCorpus {
  secrets: string[];
  paths: string[];
  swiftSources: string[];
}

export function buildRedactCorpus(input: {
  secrets?: string[];
  paths?: string[];
  swiftSources?: string[];
}): RedactCorpus {
  return {
    secrets: uniqueNonEmpty(input.secrets ?? []),
    paths: uniqueNonEmpty(input.paths ?? []),
    swiftSources: uniqueNonEmpty(input.swiftSources ?? []),
  };
}

/**
 * Recursively collect Swift source lines from an unpacked holdout directory so
 * nothing from hidden XCUITest files can ever appear in logs or PR comments.
 */
export function collectSwiftLeakNeedles(dir: string, publicAllow: string[] = []): string[] {
  const allow = new Set(publicAllow.filter(Boolean));
  const needles: string[] = [];
  if (!fs.existsSync(dir)) return needles;

  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && (entry.name.endsWith(".swift") || entry.name.endsWith(".yml") || entry.name.endsWith(".yaml"))) {
        const text = fs.readFileSync(full, "utf8");
        for (const line of text.split(/\r?\n/)) {
          const piece = line.trim();
          if (piece.length < 10) continue;
          if (allow.has(piece)) continue;
          if ([...allow].some((item) => piece.includes(`name: ${item}`) || piece.includes(`observable_failure: ${item}`))) {
            continue;
          }
          needles.push(piece);
        }
      }
    }
  };
  walk(dir);
  return uniqueNonEmpty(needles);
}

export function redactText(text: string, corpus: RedactCorpus): string {
  if (!text) return text;
  let out = text;

  const replacements = [...corpus.swiftSources, ...corpus.paths, ...corpus.secrets]
    .filter((item) => item.length >= 4)
    .sort((a, b) => b.length - a.length);

  for (const needle of replacements) {
    out = out.split(needle).join(REDACTED);
  }

  // Strip Swift file paths & line numbers (e.g. /tmp/.../HoldoutUITests.swift:42)
  out = out.replace(/(?:\/[\w.-]+)+\/[\w.-]+\.swift(?::\d+(?::\d+)?)?/g, REDACTED);
  out = out.replace(/\b[A-Za-z0-9_]+\.swift:\d+(?::\d+)?/g, REDACTED);

  // Strip XCTAssert / XCTFail expressions if any leaked into a failure string
  out = out.replace(/XCT(?:Assert[A-Za-z0-9_]*|Fail)\s*(?:\([^\n]*\)|failed[^\n]*)/g, REDACTED);

  // Strip temp paths mentioning holdout or scenario
  out = out.replace(/(?:\/tmp\/|\/private\/tmp\/|\/var\/folders\/)[^\s"'`]+/g, (match) =>
    /holdout|scenario/i.test(match) ? REDACTED : match,
  );

  return out;
}

export function containsLeak(text: string, needles: string[]): string[] {
  const hits: string[] = [];
  for (const needle of needles) {
    if (needle && needle.length >= 4 && text.includes(needle)) {
      hits.push(needle);
    }
  }
  return hits;
}

function uniqueNonEmpty(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter((v) => v.length > 0))];
}
