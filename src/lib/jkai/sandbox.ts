import { exec } from 'child_process';
import { mkdirSync } from 'fs';
import os from 'os';
import { join } from 'path';
import { promisify } from 'util';

const execAsync = promisify(exec);

const CONTAINER_NAME = 'jkai-sandbox';
const IMAGE_NAME = 'jkai-sandbox:latest';

const SCRAPER_PROFILES_HOST = join(os.homedir(), '.openclaw', 'scraper-profiles');

/**
 * Code this process did not write runs in the jkai-sandbox container, through
 * `docker exec`, and nowhere else: the snippet runner, the scraper runners, the
 * shared browser, and any HTTP route that takes a command or a path.
 *
 * The production app runs as `johnk`, who is in the `docker` and `sudo` groups,
 * so a host shell for an untrusted caller is root on the production box. Until
 * 26 December 2026 this file also had a build lane that did run on the host,
 * for the site's own builder. `sandbox.contained-lane.test.ts` keeps it gone.
 */
export interface SandboxStatus {
  running: boolean;
  containerId?: string;
  image?: string;
  uptime?: string;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export async function getContainerStatus(): Promise<SandboxStatus> {
  try {
    const { stdout } = await execAsync(
      `docker inspect --format '{{.State.Running}}|{{.Id}}|{{.Config.Image}}|{{.State.StartedAt}}' ${CONTAINER_NAME} 2>/dev/null`,
    );
    const [running, id, image, startedAt] = stdout.trim().split('|');
    if (running === 'true') {
      const started = new Date(startedAt);
      const uptime = formatUptime(Date.now() - started.getTime());
      return { running: true, containerId: id.slice(0, 12), image, uptime };
    }
    return { running: false, containerId: id.slice(0, 12), image };
  } catch {
    return { running: false };
  }
}

export async function ensureContainerRunning(): Promise<void> {
  // Verify-then-fix: trust nothing, always re-inspect before every launch.
  const status = await getContainerStatus();
  if (status.running) return;

  try {
    await execAsync(`docker image inspect ${IMAGE_NAME} 2>/dev/null`);
  } catch {
    await buildSandboxImage();
  }

  await execAsync(`docker rm -f ${CONTAINER_NAME} 2>/dev/null`).catch(() => {});

  mkdirSync(SCRAPER_PROFILES_HOST, { recursive: true });

  await execAsync(
    `docker run -d --name ${CONTAINER_NAME} --restart unless-stopped ` +
    `--memory 2g --cpus 2 ` +
    // It runs as an unprivileged user and Chromium is launched --no-sandbox,
    // so nothing inside needs a capability or a setuid transition; the pid cap
    // bounds a fork bomb from scraped or caller-supplied code.
    `--cap-drop ALL --security-opt no-new-privileges --pids-limit 512 ` +
    `--network bridge -v jkai-workspace:/home/jkai/workspace ` +
    `-v ${SCRAPER_PROFILES_HOST}:/home/jkai/scraper-profiles ${IMAGE_NAME}`,
  );
  clearContainerIpCache();

  // Post-condition check: make sure the container actually came up. A failed
  // `docker run` can succeed at the CLI level but leave the container stopped
  // (e.g. bad image, port conflict). Don't let callers proceed into a dead pipe.
  const after = await getContainerStatus();
  if (!after.running) {
    throw new Error(
      `Sandbox container ${CONTAINER_NAME} failed to start after docker run`,
    );
  }
}

export async function buildSandboxImage(): Promise<void> {
  const { join } = await import('path');
  const dockerfilePath = join(process.cwd(), 'docker', 'jkai-sandbox');
  await execAsync(`docker build -t ${IMAGE_NAME} ${dockerfilePath}`, { timeout: 300000 });
}

let cachedContainerIp: string | null = null;

export async function getContainerIp(): Promise<string> {
  if (cachedContainerIp) return cachedContainerIp;
  const { stdout } = await execAsync(
    `docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' ${CONTAINER_NAME}`,
  );
  cachedContainerIp = stdout.trim();
  return cachedContainerIp;
}

export function clearContainerIpCache(): void {
  cachedContainerIp = null;
}

/**
 * Run a command inside the jkai-sandbox container. Never touches the host.
 */
export async function execInContainer(
  command: string,
  timeout = 120000,
): Promise<ExecResult> {
  try {
    // Base64-encode the command to preserve newlines and special characters
    // A fresh file per call, not one fixed path, so two calls at once cannot
    // run each other's scripts.
    const b64 = Buffer.from(command).toString('base64');
    const { stdout, stderr } = await execAsync(
      `docker exec ${CONTAINER_NAME} bash -c 'f=$(mktemp) && echo ${b64} | base64 -d > "$f" && bash "$f"; rc=$?; rm -f "$f"; exit $rc'`,
      { timeout, maxBuffer: 5 * 1024 * 1024 },
    );
    return { stdout, stderr, exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: err.stdout || '',
      stderr: err.stderr || err.message,
      exitCode: err.code || 1,
    };
  }
}

/**
 * Write a file inside the jkai-sandbox container. Never touches the host
 * filesystem — in particular, never the production checkout the web process
 * is running from.
 */
export async function writeFileInContainer(
  filePath: string,
  content: string,
  timeout = 30000,
): Promise<ExecResult> {
  const b64 = Buffer.from(content).toString('base64');
  return execInContainer(`echo '${b64}' | base64 -d > ${filePath}`, timeout);
}

// --- Published pages ---

const PUBLISHED_DIR = `${process.cwd()}/data/jkai-projects`;

/** Where one-file pages and the apps the builder once published are served from. */
export function getPublishedDir(): string {
  return PUBLISHED_DIR;
}

// --- Utilities ---

function formatUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
