const VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

export function interpolateString(input: string, vars: Record<string, string>): string {
  return input.replace(VAR_RE, (match, name: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, name)) {
      return vars[name] ?? "";
    }
    return match;
  });
}

export function interpolateValue<T>(value: T, vars: Record<string, string>): T {
  if (typeof value === "string") {
    return interpolateString(value, vars) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolateValue(item, vars)) as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = interpolateValue(v, vars);
    }
    return out as T;
  }
  return value;
}

export function builtinVars(extra: Record<string, string> = {}): Record<string, string> {
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return {
    unique,
    timestamp: String(Date.now()),
    ...extra,
  };
}
