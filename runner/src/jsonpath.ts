/**
 * Minimal JSON path helper for v0.1 assertions and extraction.
 * Supports: $, $.a.b, a.b, $[0], $.items[0].id, $[*].id, body.id
 */
export function getJsonPath(data: unknown, pathExpr: string): unknown {
  if (!pathExpr || pathExpr === "$" || pathExpr === "body") {
    return data;
  }

  let path = pathExpr.trim();
  if (path.startsWith("body.")) {
    path = path.slice(5);
  }
  if (path.startsWith("$.")) {
    path = path.slice(2);
  } else if (path.startsWith("$")) {
    path = path.slice(1);
  }

  const tokens = tokenize(path);
  return walk(data, tokens);
}

function tokenize(path: string): Array<string | number | "*"> {
  const tokens: Array<string | number | "*"> = [];
  const re = /([^[.\]]+)|\[(\d+|\*)\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(path)) !== null) {
    if (match[1] !== undefined) {
      tokens.push(match[1]);
    } else if (match[2] === "*") {
      tokens.push("*");
    } else if (match[2] !== undefined) {
      tokens.push(Number(match[2]));
    }
  }
  return tokens;
}

function walk(current: unknown, tokens: Array<string | number | "*">): unknown {
  if (tokens.length === 0) {
    return current;
  }
  const [head, ...rest] = tokens;
  if (head === "*") {
    if (!Array.isArray(current)) {
      return undefined;
    }
    return current.map((item) => walk(item, rest));
  }
  if (typeof head === "number") {
    if (!Array.isArray(current)) {
      return undefined;
    }
    return walk(current[head], rest);
  }
  if (current && typeof current === "object" && head !== undefined) {
    return walk((current as Record<string, unknown>)[head], rest);
  }
  return undefined;
}

export function jsonContains(haystack: unknown, needle: unknown): boolean {
  if (needle === undefined) {
    return haystack !== undefined;
  }
  if (Array.isArray(haystack)) {
    return haystack.some((item) => deepEqual(item, needle) || jsonContains(item, needle));
  }
  if (haystack && typeof haystack === "object" && needle && typeof needle === "object" && !Array.isArray(needle)) {
    const obj = haystack as Record<string, unknown>;
    const want = needle as Record<string, unknown>;
    const keysMatch = Object.entries(want).every(([k, v]) => deepEqual(obj[k], v) || jsonContains(obj[k], v));
    if (keysMatch) {
      return true;
    }
    return Object.values(obj).some((v) => jsonContains(v, needle));
  }
  return deepEqual(haystack, needle);
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (typeof a !== typeof b) {
    // Allow number/string comparison for extracted IDs.
    if ((typeof a === "number" || typeof a === "string") && (typeof b === "number" || typeof b === "string")) {
      return String(a) === String(b);
    }
    return false;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ak = Object.keys(a as object);
    const bk = Object.keys(b as object);
    if (ak.length !== bk.length) {
      return false;
    }
    return ak.every((k) =>
      deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    );
  }
  return false;
}

export function stringifyExtracted(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}
