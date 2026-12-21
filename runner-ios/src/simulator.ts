import { spawn } from "node:child_process";

export interface SimctlDevice {
  udid: string;
  name: string;
  state: string;
  isAvailable: boolean;
}

export interface SimctlListPayload {
  devices: Record<string, SimctlDevice[]>;
}

export interface SelectedSimulator {
  udid: string;
  name: string;
  runtime: string;
}

/**
 * Select the best available iOS Simulator device from `xcrun simctl list devices available -j`.
 */
export function selectSimulatorDevice(
  payload: SimctlListPayload,
  preferredDevice: string,
  preferredIosVersion?: string,
): SelectedSimulator {
  const iosRuntimes = Object.entries(payload.devices || {})
    .filter(([runtime]) => runtime.includes("SimRuntime.iOS-"))
    .sort(([a], [b]) => compareRuntimeVersion(b, a));

  if (iosRuntimes.length === 0) {
    throw new Error("No available iOS Simulator runtimes found");
  }

  const versionNeedle =
    preferredIosVersion && preferredIosVersion !== "latest"
      ? preferredIosVersion.replace(/\./g, "-")
      : null;

  const filteredRuntimes = versionNeedle
    ? iosRuntimes.filter(([runtime]) => runtime.includes(`iOS-${versionNeedle}`))
    : iosRuntimes;
  const searchRuntimes = filteredRuntimes.length > 0 ? filteredRuntimes : iosRuntimes;

  // 1. Exact device name match on newest matching runtime
  for (const [runtime, devices] of searchRuntimes) {
    const exact = devices.find(
      (d) => d.isAvailable && d.name.toLowerCase() === preferredDevice.toLowerCase(),
    );
    if (exact) {
      return { udid: exact.udid, name: exact.name, runtime };
    }
  }

  // 2. Any available iPhone on newest matching runtime
  for (const [runtime, devices] of searchRuntimes) {
    const iphone = devices.find((d) => d.isAvailable && /iPhone/i.test(d.name));
    if (iphone) {
      return { udid: iphone.udid, name: iphone.name, runtime };
    }
  }

  throw new Error(`No available iOS Simulator matching "${preferredDevice}" found`);
}

function compareRuntimeVersion(a: string, b: string): number {
  const parseParts = (runtime: string) => {
    const m = runtime.match(/iOS-(\d+)-(\d+)(?:-(\d+))?/);
    if (!m) return [0, 0, 0];
    return [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
  };
  const pa = parseParts(a);
  const pb = parseParts(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export async function discoverSimulator(
  preferredDevice: string,
  preferredIosVersion?: string,
): Promise<SelectedSimulator> {
  const json = await runCommand("xcrun", ["simctl", "list", "devices", "available", "-j"]);
  const payload = JSON.parse(json.stdout) as SimctlListPayload;
  return selectSimulatorDevice(payload, preferredDevice, preferredIosVersion);
}

export async function bootSimulator(udid: string): Promise<void> {
  await runCommand("xcrun", ["simctl", "boot", udid], { allowFailure: true });
  await runCommand("xcrun", ["simctl", "bootstatus", udid, "-b"]);
}

export async function installApp(udid: string, appPath: string): Promise<void> {
  await runCommand("xcrun", ["simctl", "install", udid, appPath]);
}

export async function teardownSimulator(
  udid: string | null | undefined,
  opts: { erase?: boolean } = {},
): Promise<void> {
  if (!udid) return;
  await runCommand("xcrun", ["simctl", "shutdown", udid], { allowFailure: true });
  if (opts.erase !== false) {
    await runCommand("xcrun", ["simctl", "erase", udid], { allowFailure: true });
  }
}

export function runCommand(
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; allowFailure?: boolean } = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env || process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (err) => {
      if (opts.allowFailure) resolve({ code: 1, stdout, stderr: String(err) });
      else reject(err);
    });
    child.on("close", (code) => {
      const exitCode = code ?? 1;
      if (exitCode === 0 || opts.allowFailure) {
        resolve({ code: exitCode, stdout, stderr });
      } else {
        reject(new Error(`${cmd} ${args.join(" ")} failed with exit code ${exitCode}`));
      }
    });
  });
}
