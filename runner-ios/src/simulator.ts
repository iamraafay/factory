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
 * Find the iOS Simulator the run was told to use, by name or ID, in `xcrun simctl list devices available -j`.
 * It never falls back to another one, because the run erases the Simulator it used.
 */
export function selectSimulatorDevice(
  payload: SimctlListPayload,
  device: string,
  iosVersion?: string,
): SelectedSimulator {
  const wanted = device.trim().toLowerCase();
  if (!wanted) {
    throw new Error("No Simulator chosen. Set simulatorDevice in holdout.config.yml, or pass --device");
  }
  const version = iosVersion && iosVersion !== "latest" ? iosVersion : null;
  const matches = Object.entries(payload.devices || {})
    .filter(([runtime]) => runtime.includes("SimRuntime.iOS-"))
    .filter(([runtime]) => !version || isVersion(runtime, version))
    .sort(([a], [b]) => compareRuntimeVersion(b, a))
    .map(([runtime, devices]) => ({
      runtime,
      found: devices.filter(
        (d) => d.isAvailable && (d.name.toLowerCase() === wanted || d.udid.toLowerCase() === wanted),
      ),
    }))
    .find(({ found }) => found.length > 0);

  const label = `"${device}"${version ? ` with iOS ${version}` : ""}`;
  if (!matches) {
    throw new Error(
      `No available iOS Simulator ${label}. Stopped without using another one. ` +
        "Set simulatorDevice and iosVersion, or --device and --os, to one that exists",
    );
  }
  if (matches.found.length > 1) {
    throw new Error(
      `${matches.found.length} Simulators are named ${label}. Stopped without choosing one. ` +
        "Use the Simulator's ID instead of its name",
    );
  }
  const [{ udid, name }] = matches.found;
  return { udid, name, runtime: matches.runtime };
}

/** "18" matches every iOS 18, and "18.2" matches 18.2 and 18.2.1, but not 18.20. */
function isVersion(runtime: string, version: string): boolean {
  const installed = runtime.split("SimRuntime.iOS-")[1].split("-");
  return version.split(".").every((part, index) => installed[index] === part);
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
  device: string,
  iosVersion?: string,
): Promise<SelectedSimulator> {
  const json = await runCommand("xcrun", ["simctl", "list", "devices", "available", "-j"]);
  const payload = JSON.parse(json.stdout) as SimctlListPayload;
  return selectSimulatorDevice(payload, device, iosVersion);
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
