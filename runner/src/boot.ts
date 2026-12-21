import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sanitizedTargetEnv } from "./env.js";
import { parseTimeoutMs } from "./parse.js";
import type { BootConfig, HealthcheckConfig, HoldoutConfig } from "./types.js";

export interface BootHandle {
  baseUrl: string;
  port: number;
  mode: "none" | "subprocess" | "docker";
  logs: () => string;
  stop: () => Promise<void>;
}

export async function bootTarget(targetDir: string, config: HoldoutConfig): Promise<BootHandle> {
  const boot = config.boot ?? {};
  const port = boot.port ?? 3847;
  const timeoutMs = parseTimeoutMs(boot.timeout, 30_000);
  const baseUrl = config.base_url || healthcheckBaseUrl(boot, port) || `http://127.0.0.1:${port}`;

  if (!boot.cmd) {
    return {
      baseUrl,
      port,
      mode: "none",
      logs: () => "",
      stop: async () => undefined,
    };
  }

  const dockerWanted = dockerEnabled(boot);
  const dockerAvailable = dockerWanted ? await hasDocker() : false;
  if (dockerWanted && dockerAvailable) {
    return bootDocker(targetDir, boot, port, timeoutMs, baseUrl);
  }
  return bootSubprocess(targetDir, boot, port, timeoutMs, baseUrl);
}

function dockerEnabled(boot: BootConfig): boolean {
  if (boot.docker === true) return true;
  if (boot.docker && typeof boot.docker === "object") {
    return boot.docker.enabled !== false;
  }
  return false;
}

function healthcheckBaseUrl(boot: BootConfig, port: number): string | undefined {
  const hc = normalizeHealthcheck(boot.healthcheck, port);
  const url = hc?.http || hc?.url;
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.origin;
  } catch {
    return undefined;
  }
}

function normalizeHealthcheck(
  healthcheck: BootConfig["healthcheck"],
  port: number,
): HealthcheckConfig | undefined {
  if (!healthcheck) {
    return { http: `http://127.0.0.1:${port}/health` };
  }
  if (typeof healthcheck === "string") {
    if (/^https?:\/\//i.test(healthcheck)) {
      return { http: healthcheck };
    }
    return { cmd: healthcheck };
  }
  return healthcheck;
}

async function bootSubprocess(
  targetDir: string,
  boot: BootConfig,
  port: number,
  timeoutMs: number,
  baseUrl: string,
): Promise<BootHandle> {
  const cwd = path.resolve(targetDir, boot.cwd || ".");
  const env = sanitizedTargetEnv({
    ...(boot.env ?? {}),
    PORT: String(boot.env?.PORT || port),
    HOST: boot.env?.HOST || "127.0.0.1",
  });

  let output = "";
  const child = spawn(boot.cmd as string, {
    cwd,
    env,
    shell: true,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    output += String(chunk);
  });

  const stop = async () => {
    await killProcessTree(child);
  };

  try {
    await waitForHealth(boot, port, timeoutMs, cwd, env, () => output);
    return {
      baseUrl,
      port,
      mode: "subprocess",
      logs: () => output,
      stop,
    };
  } catch (err) {
    await stop();
    throw err;
  }
}

async function bootDocker(
  targetDir: string,
  boot: BootConfig,
  port: number,
  timeoutMs: number,
  baseUrl: string,
): Promise<BootHandle> {
  const image =
    (typeof boot.docker === "object" && boot.docker?.image) || "node:22-bookworm";
  const name = `holdout-target-${process.pid}-${Date.now()}`;
  const env = sanitizedTargetEnv({
    ...(boot.env ?? {}),
    PORT: String(port),
    HOST: "0.0.0.0",
  });

  const dockerArgs = [
    "run",
    "--rm",
    "-d",
    "--name",
    name,
    "-v",
    `${path.resolve(targetDir)}:/target`,
    "-w",
    "/target",
    "-p",
    `${port}:${port}`,
  ];
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined && ["PORT", "HOST", "NODE_ENV"].includes(k)) {
      dockerArgs.push("-e", `${k}=${v}`);
    }
  }
  dockerArgs.push(image, "sh", "-lc", boot.cmd as string);

  let output = "";
  await runCapture("docker", dockerArgs, process.cwd(), sanitizedTargetEnv(), (chunk) => {
    output += chunk;
  });

  const stop = async () => {
    await runCapture("docker", ["rm", "-f", name], process.cwd(), sanitizedTargetEnv(), () => undefined).catch(
      () => undefined,
    );
  };

  try {
    await waitForHealth(boot, port, timeoutMs, targetDir, env, () => output);
    return {
      baseUrl,
      port,
      mode: "docker",
      logs: () => output,
      stop,
    };
  } catch (err) {
    await stop();
    throw err;
  }
}

async function waitForHealth(
  boot: BootConfig,
  port: number,
  timeoutMs: number,
  cwd: string,
  env: NodeJS.ProcessEnv,
  logs: () => string,
): Promise<void> {
  const hc = normalizeHealthcheck(boot.healthcheck, port);
  const deadline = Date.now() + timeoutMs;
  let lastError = "healthcheck did not succeed";

  while (Date.now() < deadline) {
    try {
      if (hc?.cmd) {
        const code = await runExit(hc.cmd, cwd, env, 5_000);
        if (code === 0) return;
        lastError = "healthcheck command failed";
      } else {
        const url = hc?.http || hc?.url || `http://127.0.0.1:${port}/health`;
        const expectStatus = hc?.expect_status ?? 200;
        const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
        if (res.status === expectStatus) return;
        lastError = `healthcheck returned ${res.status}`;
      }
    } catch {
      lastError = "healthcheck not ready";
    }
    await sleep(200);
  }

  const snippet = logs().trim().slice(-400);
  throw new Error(snippet ? `Target failed healthcheck: ${lastError}` : `Target failed healthcheck: ${lastError}`);
}

async function killProcessTree(child: ChildProcess): Promise<void> {
  if (!child.pid) return;
  const pid = child.pid;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
      // already gone
    }
  }
  await sleep(300);
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      child.kill("SIGKILL");
    } catch {
      // already gone
    }
  }
}

function hasDocker(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("docker", ["info"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

function runExit(cmd: string, cwd: string, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, { cwd, env, shell: true, stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(1);
    }, timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve(1);
    });
  });
}

function runCapture(
  cmd: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  onData: (chunk: string) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (c) => onData(String(c)));
    child.stderr.on("data", (c) => onData(String(c)));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} failed`));
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function configExists(targetDir: string): boolean {
  return fs.existsSync(path.join(targetDir, "holdout.config.yml"));
}
