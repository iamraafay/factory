const REDACTED = "[redacted]";

export interface RedactCorpus {
  secrets: string[];
  paths: string[];
  yamlSources: string[];
  assertionStrings: string[];
}

export function buildRedactCorpus(input: {
  secrets?: string[];
  paths?: string[];
  yamlSources?: string[];
  assertionStrings?: string[];
}): RedactCorpus {
  return {
    secrets: uniqueNonEmpty(input.secrets ?? []),
    paths: uniqueNonEmpty(input.paths ?? []),
    yamlSources: uniqueNonEmpty(input.yamlSources ?? []),
    assertionStrings: uniqueNonEmpty(input.assertionStrings ?? []),
  };
}

const GENERIC_STRINGS = new Set([
  "http",
  "https",
  "cli",
  "browser",
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "true",
  "false",
  "stdout",
  "stderr",
  "title",
  "path",
  "json",
  "body",
]);

export function collectAssertionStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    if (value.length >= 8 && !GENERIC_STRINGS.has(value)) out.push(value);
    return out;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAssertionStrings(item, out);
    return out;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      collectAssertionStrings(v, out);
    }
  }
  return out;
}

export function yamlLeakNeedles(sourceText: string, publicAllow: string[] = []): string[] {
  const allow = new Set(publicAllow.filter(Boolean));
  const needles: string[] = [];
  const trimmed = sourceText.trim();
  if (trimmed.length >= 8) {
    needles.push(trimmed);
  }
  for (const line of sourceText.split(/\r?\n/)) {
    const piece = line.trim();
    if (piece.length < 8) continue;
    if (allow.has(piece)) continue;
    if ([...allow].some((item) => piece === `name: ${item}` || piece === `observable_failure: ${item}` || piece === `observable_failure: "${item}"`)) {
      continue;
    }
    needles.push(piece);
  }
  return uniqueNonEmpty(needles);
}

export function redactText(text: string, corpus: RedactCorpus): string {
  if (!text) return text;
  let out = text;

  const replacements = [
    ...corpus.yamlSources,
    ...corpus.paths,
    ...corpus.secrets,
    ...corpus.assertionStrings,
  ]
    .filter((item) => item.length >= 4)
    .sort((a, b) => b.length - a.length);

  for (const needle of replacements) {
    if (!needle) continue;
    out = out.split(needle).join(REDACTED);
  }

  // Strip leftover YAML-looking dumps and absolute temp paths that mention holdout.
  out = out.replace(/(?:\/tmp\/|\/var\/folders\/)[^\s"'`]+/g, (match) =>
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
