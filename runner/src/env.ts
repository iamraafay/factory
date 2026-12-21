const KEEP = new Set([
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "TERM",
  "TMPDIR",
  "TMP",
  "TEMP",
  "NODE_ENV",
  "NODE_OPTIONS",
  "NODE_PATH",
  "npm_config_cache",
  "npm_config_user_agent",
  "PORT",
  "HOST",
  "PWD",
  "OLDPWD",
  "CI",
]);

const BLOCK_PREFIX = /^(HOLDOUT_|GITHUB_|GH_|CURSOR_|AWS_|AZURE_)/i;
const SECRETISH = /(TOKEN|SECRET|PASSWORD|PASSWD|PRIVATE_KEY|DEPLOY_KEY|API_KEY|ACCESS_KEY|CREDENTIAL)$/i;
const SECRET_VALUE_NAMES = new Set([
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "HOLDOUT_READ_TOKEN",
  "HOLDOUT_DEPLOY_KEY",
  "HOLDOUT_SCENARIOS_B64",
  "ACTIONS_RUNTIME_TOKEN",
  "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
]);

export function isSecretEnvName(name: string): boolean {
  return BLOCK_PREFIX.test(name) || SECRETISH.test(name);
}

export function isSecretValueEnvName(name: string): boolean {
  return SECRET_VALUE_NAMES.has(name) || SECRETISH.test(name);
}

export function collectSecretValues(env: NodeJS.ProcessEnv = process.env): string[] {
  const values: string[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (!value) continue;
    // Redact credential values only. Public GitHub metadata such as
    // GITHUB_WORKFLOW="Holdout Verify" or GITHUB_JOB="holdout" must stay visible.
    if (isSecretValueEnvName(name) && value.length >= 4) {
      values.push(value);
    }
  }
  return values;
}

export function sanitizedTargetEnv(
  extra: Record<string, string> = {},
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (KEEP.has(name) || name.startsWith("npm_")) {
      if (!isSecretEnvName(name)) {
        out[name] = value;
      }
    }
  }
  for (const [name, value] of Object.entries(extra)) {
    if (!isSecretEnvName(name)) {
      out[name] = value;
    }
  }
  return out;
}
