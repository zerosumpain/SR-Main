import { spawn } from 'child_process';
import { join, dirname } from 'path';
import { PiRpc, registerPiWorker, instructionIds, type RpcEvent } from './pi-rpc';
import { deliverPendingInstructions, markInstructionsApplied } from './pending-messages';
import { ensureDelivery, loadDelivery, mutateDelivery } from '$lib/jkai/development-state.server';
import { db } from '$lib/db';
import { jkaiIterations } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { emitLog, emitLive } from './log-emitter';
import { piLiveUpdate, piToolCode, type PiAssistantUpdate } from './pi-live';
import { recordBuildUsage } from '$lib/server/models/usage';
import type { PriceSnapshot } from '$lib/server/models/types';
import type { ActionRecord, BudgetConfig, FailureEnvelope, FailureKind } from './types';
import type { JkaiBuild, JkaiIteration } from '$lib/db/schema';
import { getOpenRouterApiKey } from '$lib/server/models/settings';
import { opencodeGoTwin } from '$lib/constants/opencode-go';
import { coerceModelContext } from '$lib/constants/default-models';
import { toCodexSlug } from '$lib/server/models/codex-catalogue';
import { registerActiveChild, clearActiveChild } from './interrupt-registry';
import { stripNulls } from './strip-nulls';
import { describeDbError } from './db-error';
import { ensurePiCodexAuth, isCodexAuthRejection } from './pi-codex-auth';
import { buildChildEnvironment } from './sandbox';
import { buildConfinementEnabled, CONFINE_INTERPRETER, confinedArgs } from './build-confine';

/** pi's built-ins the agent always needs. Never narrowed at runtime. */
export const BASE_PI_TOOLS = ['read', 'bash', 'edit', 'write', 'grep', 'find', 'ls'] as const;

/**
 * Build pi's `--tools` value.
 *
 * `--tools` is an allowlist, and pi applies it to extension-registered tools
 * as well as its own built-ins — `_refreshToolRegistry` filters
 * `extensionRunner.getAllRegisteredTools()` through the same `isAllowedTool`
 * predicate. So the previous fixed list silently stripped every one of the
 * bridged site tools before the model saw a single one, while the executor
 * logged "Tool bridge OK — 167 site tools available to the agent". Sixty days
 * of iteration actions contain zero bridged calls.
 *
 * Dropping the flag entirely is not the fix: with no allowlist pi's initial
 * active set is its four defaults (read, bash, edit, write), which would
 * quietly deactivate grep, find and ls.
 *
 * An empty or missing bridge list yields exactly the built-ins — the bridge
 * failing closed must never widen what the agent can reach.
 */
export function buildToolAllowlist(bridgedToolNames?: readonly string[]): string {
  const seen = new Set<string>(BASE_PI_TOOLS);
  for (const name of bridgedToolNames ?? []) {
    // Allow-list the charset rather than deny-listing separators. These names
    // are not all internal: `custom_tools` rows are registered into the same
    // registry with LLM-supplied names and no character validation at the
    // insert, and this value goes into a shell command line. A comma would
    // split one name into two bogus entries and whitespace would never match
    // a registered tool, but a quote or a semicolon is a different problem.
    if (typeof name === 'string' && /^[A-Za-z0-9_.-]+$/.test(name)) seen.add(name);
  }
  return [...seen].join(',');
}

const CONTAINER_NAME = 'jkai-sandbox';

/** `docker exec` argv for container-mode pi. Names only: values come from the client env. */
export function dockerExecPiArgs(workdir: string, envNames: string[], piCmd: string): string[] {
  return ['exec', '-i', '-w', workdir, ...envNames.flatMap((name) => ['-e', name]), CONTAINER_NAME, 'bash', '-c', piCmd];
}
const HOST_MODE = process.env.JKAI_BUILDS_HOSTMODE === '1';

/**
 * The pi version this code is written against.
 *
 * MUST equal `jkai.piVersion` in package.json — `pi-runner.invocation.test.ts`
 * fails if they drift. package.json is the canonical pin because the Dockerfile
 * and the host install step can read it without a TypeScript toolchain; this
 * constant is a literal rather than an import so nothing has to resolve a JSON
 * file at runtime inside the bundled server.
 *
 * Why pin at all, when pi is "just a CLI":
 *
 *  - Two behaviours we depend on are pi INTERNALS with no compatibility
 *    promise. `--tools` filtering extension-registered tools was found by
 *    reading 0.72.1's `dist/core/agent-session.js`; the Codex `transport: auto`
 *    hang is worked around by writing a `.pi/settings.json` because there is no
 *    flag and no env var. Either could change in a patch release.
 *  - Both failures are SILENT. The allowlist one stripped all 167 bridged site
 *    tools for sixty days while the log said "Tool bridge OK". A version bump
 *    that reintroduces it would not crash anything — builds would just quietly
 *    get worse.
 *  - `npm install -g` floats to latest and overwrites in place, so without a
 *    recorded number there is nothing to roll back TO.
 */
export const PI_VERSION = '0.84.4';

/**
 * The npm package `PI_VERSION` is a version OF.
 *
 * A version pin cannot notice the package moving, and pi moved: upstream
 * renamed from `@mariozechner/pi-coding-agent` to `@earendil-works/pi-coding-agent`
 * and stopped publishing under the old name at exactly 0.73.1 — the version we
 * are pinned to. So `npm view @mariozechner/pi-coding-agent version` answered
 * `0.73.1` for sixteen weeks while upstream shipped eleven minors elsewhere.
 * Any freshness check written against the pinned name would have reported us
 * current the entire time, which is the same silent-degradation shape the
 * version pin itself exists to prevent.
 *
 * Recorded here (a literal copy of `jkai.piPackage`, guarded by the same drift
 * test as `PI_VERSION`) so the install hints below name the right thing, and so
 * `scripts/check-pi-version.mjs` has one place to read the pinned identity from.
 */
export const PI_PACKAGE = '@earendil-works/pi-coding-agent';

/**
 * `pi --version` for the binary we are actually about to run, cached per
 * process. Container mode asks the container, host mode asks the host — the two
 * are different installs and have drifted before (host 0.72.1 against a sandbox
 * image carrying 0.69.0).
 */
let piVersionProbe: Promise<string | null> | null = null;

/**
 * Run `<cmd> <args>` and pull a semver out of its output.
 *
 * Reads stdout AND stderr, which is not fastidiousness: **`pi --version` writes
 * to stderr.** A stdout-only probe returns null for a perfectly healthy pi, and
 * since a null probe is deliberately not treated as a mismatch, the whole
 * version gate would silently never fire — a pin that looks enforced and is
 * decorative. Exported so a test can prove the stderr case with a stub command.
 */
export function readVersionFrom(cmd: string, args: string[]): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch {
      resolve(null);
      return;
    }
    let out = '';
    child.stdout?.on('data', (c) => (out += String(c)));
    child.stderr?.on('data', (c) => (out += String(c)));
    // A probe that cannot answer must not block builds forever.
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve(null);
    }, 15_000);
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      // pi prints a bare semver, but tolerate a `pi 0.72.1` style prefix.
      const m = out.match(/(\d+\.\d+\.\d+)/);
      resolve(code === 0 && m ? m[1] : null);
    });
  });
}

export function resolvePiVersion(): Promise<string | null> {
  piVersionProbe ??= HOST_MODE
    ? readVersionFrom('pi', ['--version'])
    : readVersionFrom('docker', ['exec', CONTAINER_NAME, 'pi', '--version']);
  return piVersionProbe;
}

/** Test seam — drop the cached probe so a test can re-stub it. */
export function resetPiVersionProbe(): void {
  piVersionProbe = null;
}

/**
 * Fail the build when the installed pi is not the pinned one.
 *
 * Deliberately hard-fails rather than warning. The drift this guards against
 * does not announce itself: it degrades what the agent can do while every log
 * line still reads healthy, which is exactly how the `--tools` regression
 * survived sixty days. A build that stops with the two version numbers in the
 * message is diagnosed in one line and fixed in one command.
 *
 * An unreadable probe (pi missing, docker down, timeout) is NOT treated as a
 * mismatch — that failure has its own, better diagnosis further down the run.
 * Returns null when it is happy.
 */
export function assertPiVersion(found: string | null): FailureEnvelope | null {
  if (found === null || found === PI_VERSION) return null;
  const where = HOST_MODE ? `the build host` : `the ${CONTAINER_NAME} container`;
  const fix = HOST_MODE
    ? `sudo npm install -g ${PI_PACKAGE}@${PI_VERSION}`
    : `rebuild the sandbox image (docker/jkai-sandbox/Dockerfile pins it via ARG PI_VERSION)`;
  return {
    kind: 'tooling_unavailable',
    message:
      `pi ${found} is installed on ${where}, but this build expects ${PI_VERSION} ` +
      `(jkai.piVersion in package.json). Refusing to run: pi's tool-allowlist and ` +
      `Codex-transport behaviour are internals we depend on, and a mismatch degrades ` +
      `builds silently rather than crashing them. Either install the pin — ${fix} — ` +
      `or, if the new version is wanted, move the pin in a PR and let a canary build prove it.`,
    attempts: 1,
  };
}

// --- Pi JSON event shape (based on pi 0.68 actual output) ---
//
// message_end events carry the canonical shape:
//   role: "user"       → content: [{type:"text", text}]
//   role: "assistant"  → content: [{type:"thinking", thinking}, {type:"toolCall", id, name, arguments}, {type:"text", text}, ...]
//   role: "toolResult" → toolCallId, toolName, content:[{type:"text", text}], isError

interface PiContent {
  type: string;
  text?: string;
  thinking?: string;
  id?: string;
  name?: string;
  arguments?: Record<string, unknown>;
}

interface PiMessage {
  role: 'user' | 'assistant' | 'toolResult';
  content?: PiContent[];
  toolCallId?: string;
  toolName?: string;
  isError?: boolean;
  usage?: { input: number; output: number; totalTokens: number; cost?: { total: number } };
  errorMessage?: string;
  stopReason?: string;
  httpStatus?: number;
  errorCode?: string;
}

interface PiEvent {
  type: string;
  id?: string; method?: string; title?: string;
  message?: PiMessage;
  // message_update events carry streaming deltas; we only need a few fields.
  assistantMessageEvent?: PiAssistantUpdate;
  toolCallId?: string; toolName?: string;
  partialResult?: { content?: Array<{ type?: string; text?: string }> };

}

// --- Result ---

export interface PiRunResult {
  actions: ActionRecord[];
  messages: Array<{ role: string; content: string }>;
  finalAssistantText: string;
  tokensUsed: number;
  errorMessage: string | null;
  failure: FailureEnvelope | null;
}

// --- Provider resolution ---

export interface PiInvocation {
  /** Provider name in PI's vocabulary, for `--provider`. */
  provider: 'openrouter' | 'openai-codex';
  /** Model id in PI's vocabulary, for `--model`. */
  modelId: string;
  /** Env var to hand pi the API key in, or null when pi authenticates itself
   *  from its own `~/.pi/agent/auth.json` (that is the Codex case). */
  apiKeyEnv: 'OPENROUTER_API_KEY' | null;
}

/**
 * Translate a stored build model context into the flags pi understands.
 *
 * Pi has its own provider registry and has never heard of our provider names.
 * A build saved from the picker as `{provider: 'codex', modelId:
 * 'codex/gpt-5.6-terra'}` was handed to the CLI verbatim and died on startup
 * with `Unknown provider "codex"` — after the tool bridge had printed its own
 * banner, so the failure read like a mid-run crash rather than a bad flag.
 *
 * Codex maps onto pi's first-class `openai-codex` provider, NOT our
 * `jkai-codex-bridge`. Both can now do tool calls, but the bridge starts a
 * fresh Codex process per turn (~10 s) and carries ~9,700 tokens of the Codex
 * CLI's own instructions on every single call. For chat that is a rounding
 * error; for an agent making hundreds of tool calls per iteration it is the
 * difference between slow and unusable. Pi talks the Codex Responses API
 * directly — the same route chat uses, with real function tools.
 *
 * That route authenticates from pi's OWN ChatGPT OAuth in
 * `~/.pi/agent/auth.json` (`pi`, then `/login`), which is a separate login
 * from the bridge's `~/.codex/auth.json`. Deliberately so: both refresh their
 * tokens, and OpenAI rotates the refresh token on each refresh, so sharing one
 * credential between two clients would have them invalidate each other.
 */
export function piInvocation(ctx: { provider?: string | null; modelId: string }): PiInvocation {
  const coerced = coerceModelContext({ provider: ctx.provider ?? undefined, modelId: ctx.modelId });
  if (coerced.provider === 'codex') {
    // Bare slug: pi wants `gpt-5.6-terra`, our ids carry a `codex/` prefix so
    // that provider stays recoverable from a bare persisted string.
    //
    // Pi's bundled model catalogue lags OpenAI (0.72.1 stops at gpt-5.5), so
    // the current 5.6 line comes back as `Model "…" not found for provider
    // "openai-codex". Using custom model id.` — a warning, not an error: pi
    // passes an unknown id straight through to the API, which is what we want.
    return { provider: 'openai-codex', modelId: toCodexSlug(coerced.modelId), apiKeyEnv: null };
  }
  // The pinned pi knows OpenCode Go at an address that has since moved, and it
  // sends no session id, which Go requires. A build whose default is a Go model
  // runs the same model on OpenRouter instead.
  //
  // Everything else runs on OpenRouter, including legacy rows persisted with
  // provider 'zai' from the direct-z.ai era — coerceModelContext remaps those
  // bare GLM ids onto z-ai/* slugs. Passing `--provider zai` through to pi
  // (which has a zai provider of its own) while handing it an OpenRouter key
  // would fail on a credential mismatch.
  return { provider: 'openrouter', modelId: opencodeGoTwin(coerced.modelId), apiKeyEnv: 'OPENROUTER_API_KEY' };
}

/**
 * Clamp a thinking level the chosen provider would reject.
 *
 * The GPT-5.6 line 400s on `reasoning_effort: minimal` (found via the bridge,
 * PR #151). The build form offers `minimal` for every model, so without this a
 * Codex build picked with minimal thinking fails every iteration on a
 * validation error that says nothing about thinking levels.
 *
 * The same is true at the other end since the ladder gained `max` for Astra and
 * the 5.6 line: that reaches Codex through the site's own bridge, but a BUILD
 * goes through pi, and the pinned pi (see PI_VERSION) predates the rung — its
 * catalogue stops at gpt-5.5. Clamp to the deepest each provider does know:
 * `xhigh` for Codex, `high` for OpenRouter's unified enum.
 */
export function piThinkingLevel(provider: PiInvocation['provider'], level: string | undefined): string | undefined {
  if (provider === 'openai-codex' && level === 'minimal') return 'low';
  if (level === 'max') return provider === 'openai-codex' ? 'xhigh' : 'high';
  return level;
}

/**
 * Pin pi's Codex transport to SSE for one workspace.
 *
 * Pi's Codex provider defaults to `transport: "auto"`, which tries a WebSocket
 * to chatgpt.com first and only falls back to SSE if that *errors*. From the
 * VPS it does not error, it hangs (measured 2026-08-09, pi 0.72.1): one turn
 * streamed its whole answer and then left the process alive indefinitely,
 * another produced no events at all for 200s. Both shapes reach us as a silent
 * stream and get killed by the 180s idle watchdog, i.e. every Codex iteration
 * would cost three wasted minutes and be filed as `stalled` — the failure kind
 * that names the watchdog and not the cause. The same prompt over SSE answered
 * in 4s and exited 0.
 *
 * Transport is settable only through pi's settings files — there is no CLI flag
 * and no env var — so this drops a project-level one into the workspace pi runs
 * in. Project settings beat global, so the fix travels with the code instead of
 * living as undocumented host state that a fresh build host would lack. Only
 * the Codex provider reads the setting, so it cannot affect an OpenRouter run.
 *
 * `.git/info/exclude` keeps it out of the build's diff: a change-request build
 * commits its own work, and a stray `.pi/settings.json` in a PR is noise the
 * agent would have to explain.
 */
export async function pinCodexTransport(workdir: string): Promise<void> {
  const { mkdir, writeFile, readFile, appendFile } = await import('fs/promises');
  await mkdir(join(workdir, '.pi'), { recursive: true });
  await writeFile(
    join(workdir, '.pi', 'settings.json'),
    JSON.stringify({ transport: 'sse' }, null, 2) + '\n',
  );
  try {
    const excludePath = join(workdir, '.git', 'info', 'exclude');
    const current = await readFile(excludePath, 'utf8');
    if (!/^\.pi\/$/m.test(current)) {
      await appendFile(excludePath, `${current.endsWith('\n') ? '' : '\n'}.pi/\n`);
    }
  } catch {
    // No git repo, or a worktree whose .git is a file — the settings file is
    // still in place, which is the part that matters.
  }
}

async function resolveApiKey(envVar: 'OPENROUTER_API_KEY'): Promise<{ envVar: string; value: string }> {
  // Legacy build rows persisted with provider 'zai' (direct-z.ai era) also land
  // here and get the OpenRouter key instead of throwing — GLM is served via
  // OpenRouter's z-ai/* slugs.
  const key = await getOpenRouterApiKey();
  if (!key) throw new Error('OpenRouter API key not configured');
  return { envVar, value: key };
}

// --- Shell-escape helper ---

function sh(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

// --- Content helpers ---

function summarizeArgs(args: Record<string, unknown> | undefined): string {
  if (!args) return '';
  const a = args as { command?: string; path?: string; content?: string; pattern?: string; oldString?: string; newString?: string };
  if (typeof a.command === 'string') return a.command;
  if (typeof a.path === 'string') {
    if (typeof a.content === 'string') return `write ${a.path}\n${a.content}`;
    if (typeof a.oldString === 'string') return `edit ${a.path}\n- ${a.oldString}\n+ ${a.newString ?? ''}`;
    return a.path;
  }
  if (typeof a.pattern === 'string') return a.pattern;
  return JSON.stringify(args, null, 2);
}

// --- Main runner ---

export interface PiRunOptions {
  build: JkaiBuild;
  iteration: JkaiIteration;
  workdir: string;
  systemPrompt: string;
  userPrompt: string;
  maxOutputTokens?: number;
  maxWallClockMs?: number;
  /** Optional live-mutable deadline (Unix ms). If set, overrides maxWallClockMs
   *  and allows the orchestrator to extend the deadline mid-run. */
  deadlineRef?: { current: number };
  isStopped: () => boolean;
  /** Paths inside the sandbox to load as pi extensions (`-e <path>`).
   *  When unset, falls back to `--no-extensions`. */
  extensions?: string[];
  /** Paths inside the sandbox to load as pi skills (`--skill <path>`).
   *  When unset, falls back to `--no-skills`. */
  skillDirs?: string[];
  /** Pi thinking level: off | minimal | low | medium | high | xhigh. */
  thinkingLevel?: string;
  /** Extra env vars to inject into the sandbox container for this run. */
  extraEnv?: Record<string, string>;
  /**
   * Names of the bridged site tools, from the manifest preflight.
   *
   * These MUST be added to pi's `--tools` allowlist or the model never sees
   * them, however healthily the extension registers them. Empty means the
   * bridge is unusable this iteration; the agent then gets built-ins only.
   */
  bridgedToolNames?: string[];
}

export async function runPi(opts: PiRunOptions): Promise<PiRunResult> {
  const {
    build,
    iteration,
    workdir,
    systemPrompt,
    userPrompt,
    maxWallClockMs = 30 * 60 * 1000,
    deadlineRef,
    isStopped,
  } = opts;
  const deadline = deadlineRef ?? { current: Date.now() + maxWallClockMs };

  const { provider, modelId, apiKeyEnv } = piInvocation({
    provider: build.modelProvider,
    modelId: build.modelId ?? 'anthropic/claude-sonnet-4.5',
  });
  const auth = apiKeyEnv ? await resolveApiKey(apiKeyEnv) : null;

  // Version gate, before any work is done. Cached per process, so this costs
  // one `pi --version` for the lifetime of the sidecar, not one per iteration.
  const installedPiVersion = await resolvePiVersion();
  const versionFailure = assertPiVersion(installedPiVersion);
  if (versionFailure) {
    await emitLog(build.id, 'system', versionFailure.message, iteration.id);
    return {
      actions: [],
      messages: [],
      finalAssistantText: '',
      tokensUsed: 0,
      errorMessage: versionFailure.message,
      failure: versionFailure,
    };
  }

  // The token this run starts with, so a refusal can be matched to it.
  let codexAccess: string | null = null;
  if (provider === 'openai-codex' && HOST_MODE) {
    // Host mode only: in container mode `workdir` is a path inside the sandbox,
    // not one this process can write to. Codex builds need host mode anyway —
    // the ChatGPT OAuth lives in the host user's ~/.pi/agent/auth.json.
    await pinCodexTransport(workdir);
    // pi refreshes only on its own stored expiry, which the server does not
    // honour; see pi-codex-auth.ts for the run this cost.
    const auth = await ensurePiCodexAuth();
    codexAccess = auth.access;
    if (auth.refreshed) await emitLog(build.id, 'system', 'Refreshed the Codex sign-in before starting pi (it was close to expiring).', iteration.id);
    if (auth.error) await emitLog(build.id, 'system', `Codex sign-in check: ${auth.error}`, iteration.id);
  }

  const piParts = [
    'pi',
    '--mode', 'rpc',
    '--session-dir', sh(join(dirname(workdir), 'sessions')),
    '--continue',
    '--no-prompt-templates',
    '--no-themes',
    '--no-context-files',
    // Quoted like every other interpolated value here; it was the only one
    // that was not, and its contents are partly LLM-authored.
    '--tools', sh(buildToolAllowlist(opts.bridgedToolNames)),
  ];
  // Discovery is ALWAYS off; only the explicit paths below load. `~/.pi` is
  // writable to the build (pi locks beside its config), so with discovery on
  // an agent could drop an extension or skill there — or add a package to
  // settings.json — and have it load into every later build. pi keeps explicit
  // `--extension` / `--skill` paths under both flags.
  piParts.push('--no-extensions', '--no-skills');
  for (const e of opts.extensions ?? []) piParts.push('--extension', sh(e));
  for (const s of opts.skillDirs ?? []) piParts.push('--skill', sh(s));
  const thinkingLevel = piThinkingLevel(provider, opts.thinkingLevel);
  if (thinkingLevel) {
    piParts.push('--thinking', thinkingLevel);
  }
  piParts.push('--provider', provider);
  piParts.push('--model', sh(modelId));
  piParts.push('--append-system-prompt', sh(systemPrompt));
  const piCmd = piParts.join(' ');

  // Host-mode: run pi directly on the host shell with cwd=workdir. No
  // docker. The pi binary must be installed on the host at the pinned version
  // (`npm install -g <jkai.piPackage>@<jkai.piVersion>`).
  // scripts/deploy-builder.sh installs it; ci-deploy.sh does NOT — it never
  // syncs packages/ and has no pi step, so a plain merge to master leaves the
  // host binary exactly as it was. assertPiVersion above is what catches the
  // gap. (This comment previously claimed deploy.sh handled it. It never did.)
  //
  // Container-mode (legacy): docker exec -i -w workdir jkai-sandbox bash -c '<piCmd>'.
  // Workdir lives inside the container's jkai-workspace volume. Pi binary
  // lives at /usr/bin/pi inside the container image. NOTE a Codex build needs
  // pi's ChatGPT OAuth, which lives in the RUNNING USER's ~/.pi/agent/auth.json
  // — present on the VPS build host, absent inside the sandbox image, so a
  // container-mode Codex build fails at startup (classified below).
  let spawnCmd: string;
  let spawnArgs: string[];
  let spawnOpts: Parameters<typeof spawn>[2];
  if (HOST_MODE) {
    // In the builder sidecar pi and everything its bash tool runs live inside
    // the Landlock confinement (build-confine.ts). The interpreter execs bash
    // in place, so the child pid and its signals are unchanged.
    const confined = buildConfinementEnabled();
    spawnCmd = confined ? CONFINE_INTERPRETER : 'bash';
    spawnArgs = confined ? confinedArgs(['bash', '-c', piCmd]) : ['-c', piCmd];
    spawnOpts = {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: workdir,
      env: buildChildEnvironment({
        ...(auth ? { [auth.envVar]: auth.value } : {}),
        PI_OFFLINE: '1',
        PI_TELEMETRY: '0',
        ...Object.fromEntries(
          Object.entries(opts.extraEnv ?? {}).filter(([, v]) => typeof v === 'string') as [string, string][],
        ),
      }),
    };
  } else {
    // `-e NAME` without a value: docker reads it from the client's own
    // environment. `-e NAME=value` put the provider key on the docker command
    // line, where every process on the host can read it from /proc.
    const passEnv: Record<string, string> = { PI_OFFLINE: '1', PI_TELEMETRY: '0' };
    if (auth) passEnv[auth.envVar] = auth.value;
    for (const [k, v] of Object.entries(opts.extraEnv ?? {})) {
      if (typeof v === 'string') passEnv[k] = v;
    }
    spawnCmd = 'docker';
    spawnArgs = dockerExecPiArgs(workdir, Object.keys(passEnv), piCmd);
    spawnOpts = { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...passEnv } };
  }

  await emitLog(
    build.id,
    'system',
    // The version goes in the durable build log on purpose. When a build starts
    // behaving differently, "which pi ran it" is the first question and there
    // was previously no way to answer it after the fact.
    `Launching pi agent (${provider}/${modelId}) on pi ${installedPiVersion ?? 'unknown'}` +
      `${HOST_MODE ? ' on host' : ' in sandbox'}`,
    iteration.id,
  );

  const actions: ActionRecord[] = [];
  const messages: Array<{ role: string; content: string }> = [];
  let finalAssistantText = '';
  let tokensUsed = 0;
  // Separate accumulator for the cap. `usage.totalTokens` is per API CALL and
  // includes the whole re-sent conversation, so summing it grows roughly
  // quadratically with turn count and the "token cap" was really a turn cap:
  // 461,311 "tokens" in 100 seconds of wall clock is arithmetically impossible
  // as new tokens. Codex holds ~99% prompt-cache hit rates, so those re-counted
  // tokens cost almost nothing — the cap was punishing an accounting artefact.
  // `tokensUsed` stays as-is for reporting and comparability with history.
  let outputTokensUsed = 0;
  let errorMessage: string | null = null;
  // Did the PROVIDER report this, or did we synthesise it from stderr below?
  // The two are indistinguishable once both are in `errorMessage`, and they
  // must not be treated alike: a provider error may be transient and worth
  // retrying, whereas a crash whose stderr happens to contain "500" is not.
  let providerReportedError = false;
  let providerHttpStatus: number | undefined;
  let providerErrorCode: string | undefined;
  let wallClockHit = false;
  let tokenCapHit = false;
  const maxTokensPerIteration =
    (build.budgetConfig as BudgetConfig | null)?.maxTokensPerIteration ?? 0;
  // toolCallId → {name, args} captured from the most recent assistant message
  const pendingCalls = new Map<string, { name: string; args: Record<string, unknown> | undefined }>();

  const child = spawn(spawnCmd, spawnArgs, spawnOpts);
  let agentEnded = false;
  let eventChain: Promise<void> = Promise.resolve();
  const sentInstructions = new Set<number>();
  const rpc = new PiRpc((line) => {
    if (!child.stdin?.writable) throw new Error('Pi input is closed');
    child.stdin.write(line);
  });
  const unregisterWorker = registerPiWorker(build.id, rpc);
  const closed = new Promise<number>((resolve) => {
    child.once('error', (err) => { errorMessage = err.message; resolve(1); });
    child.once('close', (code) => resolve(code ?? (agentEnded ? 0 : 1)));
  });
  child.stdin?.on('error', (err) => { errorMessage ??= err.message; });
  const instructionTimer = setInterval(() => {
    void deliverPendingInstructions(build.id, sentInstructions).catch((err) => {
      void emitLog(build.id, 'error', `Instruction remains saved for recovery: ${err.message}`, iteration.id);
    });
  }, 1000);
  // spawnOpts always uses `stdio: ['pipe', 'pipe', 'pipe']` (both branches),
  // so stdout/stderr are real pipes — this guard narrows the types and would
  // only ever fire if the stdio config above is changed.
  if (!child.stdout || !child.stderr) {
    throw new Error('pi-runner: child process stdout/stderr pipes unavailable');
  }
  // Register so the WebSocket inbound `interrupt` handler can SIGTERM us.
  registerActiveChild(build.id, child);
  child.once('exit', () => clearActiveChild(build.id, child));
  // RPC keeps stdin open for steering; EOF closes a completed session.

  const stopTimer = setInterval(async () => {
    if (isStopped()) {
      try {
        child.kill('SIGTERM');
      } catch {}
    }
  }, 1000);

  // Poll the deadline (mutable) every 5s so user-initiated extensions via the
  // orchestrator's extendDeadline() take effect mid-run.
  let ownerWaitSince: number | null = null;
  const wallClockCheck = setInterval(() => {
    if (ownerWaitSince !== null) return;
    if (Date.now() >= deadline.current) {
      try {
        wallClockHit = true;
        child.kill('SIGTERM');
        emitLog(
          build.id,
          'system',
          `Pi wall-clock deadline reached`,
          iteration.id,
        );
      } catch {}
      clearInterval(wallClockCheck);
    }
  }, 5000);

  // Two-stage watchdog:
  //  - FIRST_EVENT_TIMEOUT_MS (240s) covers time-to-first-token, which can be
  //    slow when upstream (OpenRouter) is under load but still recoverable.
  //  - IDLE_TIMEOUT_MS (180s) applies once streaming has started; if the
  //    stream goes quiet mid-flight for this long, the connection has stalled.
  // A stream that never starts hits the first-event cap; one that starts and
  // then dies hits the idle cap.
  const FIRST_EVENT_TIMEOUT_MS = 240 * 1000;
  const IDLE_TIMEOUT_MS = 180 * 1000;
  // A tool call is pi executing something on our behalf — `npm run gate`,
  // `npm install`, a test suite. pi writes NOTHING to stdout for its whole
  // duration, so the idle timer above would be counting the tool's runtime as
  // upstream silence. The gate takes ~10 minutes here; at a 180s idle cap an
  // agent that runs it is killed every single time, which is precisely what
  // happened to builds #125, #126 and #131 (diagnosed 2026-08-08).
  //
  // So while any tool call is outstanding the idle timer is suspended and this
  // much longer cap applies instead, measured from when the tool started. It
  // sits above the orchestrator's own 600s gate timeout and below the 30-minute
  // wall clock, so a genuinely hung tool is still caught.
  const TOOL_TIMEOUT_MS = 15 * 60 * 1000;
  const startedAt = Date.now();
  let assistantMessageSequence = 0;
  let lastOutputAt = Date.now();
  let anyOutput = false;
  let stalled = false;
  let stalledAgeMs = 0;
  /** When the currently-outstanding batch of tool calls began; null when idle. */
  let toolBusySince: number | null = null;
  const idleCheck = setInterval(() => {
    if (ownerWaitSince !== null) return;
    const now = Date.now();

    if (toolBusySince !== null) {
      const toolAge = now - toolBusySince;
      if (toolAge > TOOL_TIMEOUT_MS) {
        stalled = true;
        stalledAgeMs = toolAge;
        try {
          child.kill('SIGTERM');
          emitLog(
            build.id,
            'error',
            `A tool call ran for ${Math.round(toolAge / 1000)}s without returning (cap ${Math.round(TOOL_TIMEOUT_MS / 1000)}s) — killed.`,
            iteration.id,
          );
        } catch {}
      }
      return;
    }

    const idleAge = now - lastOutputAt;
    const sinceStart = now - startedAt;
    const limit = anyOutput ? IDLE_TIMEOUT_MS : FIRST_EVENT_TIMEOUT_MS;
    const age = anyOutput ? idleAge : sinceStart;
    if (age > limit) {
      stalled = true;
      stalledAgeMs = age;
      try {
        child.kill('SIGTERM');
        const reason = anyOutput
          ? `Pi idle for ${Math.round(IDLE_TIMEOUT_MS / 1000)}s mid-stream with no tool running — upstream connection stalled.`
          : `Pi produced no output in ${Math.round(FIRST_EVENT_TIMEOUT_MS / 1000)}s — upstream never responded.`;
        emitLog(build.id, 'error', `${reason} Killed.`, iteration.id);
      } catch {}
    }
  }, 10000);

  let stdoutBuf = '';
  let stderrBuf = '';
  // One log line per iteration for a failing incremental write — see the
  // catch below. A repeat is always the same cause.
  let incrementalWriteFailed = false;

  child.stdout.setEncoding('utf-8');
  child.stderr.setEncoding('utf-8');

  child.stdout.on('data', (chunk: string) => {
    lastOutputAt = Date.now();
    anyOutput = true;
    stdoutBuf += chunk;
    let nlIdx = stdoutBuf.indexOf('\n');
    while (nlIdx !== -1) {
      const line = stdoutBuf.slice(0, nlIdx).trim();
      stdoutBuf = stdoutBuf.slice(nlIdx + 1);
      nlIdx = stdoutBuf.indexOf('\n');
      if (!line) continue;
      // Responses must bypass the event chain: an event may be awaiting RPC.
      let parsed: RpcEvent;
      try { parsed = JSON.parse(line); } catch { continue; }
      if (rpc.receive(parsed)) continue;
      eventChain = eventChain.then(() => handleLine(line)).catch((err) => {
        errorMessage ??= `Could not process Pi event: ${err.message}`;
        child.kill('SIGTERM');
      });
    }
  });

  child.stderr.on('data', (chunk: string) => {
    stderrBuf += chunk;
    if (stderrBuf.length > 16000) stderrBuf = stderrBuf.slice(-8000);
  });

  async function handleLine(line: string): Promise<void> {
    let ev: PiEvent;
    try {
      // Sanitise here and nowhere else. Everything the iteration persists —
      // tool arguments, tool output, assistant text, the incremental messages
      // write below — descends from this object, so one call covers the lot.
      // A U+0000 anywhere in it makes Postgres reject the whole parameter with
      // 22P05 and costs the iteration its evaluation and next steps; see
      // ./strip-nulls for what that did to build 85dac418.
      ev = stripNulls(JSON.parse(line) as PiEvent);
    } catch {
      return;
    }

    if (ev.type === 'extension_ui_request' && ev.method === 'input' && ev.id) {
      // Not commissioned: this row exists only so the owner's question has
      // somewhere to live. A forge or studio build that asks one must not
      // silently leave the archive, where its Promote and Delete actions are.
      const row = await ensureDelivery(build.id, 'Platform', [], { commissioned: false });
      const question = (ev.title ?? 'A product decision is needed').slice(0, 5000);
      const existing = row.state.decisions.find((d) => d.question === question);
      if (existing?.answer) { rpc.respond(ev.id, existing.answer); return; }
      await mutateDelivery(build.id, 'decision_requested', (s) => ({ ...s, stage: 'needs_input', decisions: existing
        ? s.decisions.map((d) => d.id === existing.id ? { ...d, requestId: ev.id } : d)
        : [...s.decisions, { id: crypto.randomUUID(), question, answer: null, requestId: ev.id }] }));
      ownerWaitSince = Date.now();
      await emitLog(build.id, 'system', `Waiting for your decision: ${question}`, iteration.id);
      return;
    }
    if (ev.type === 'agent_end') {
      agentEnded = true;
      child.stdin?.end();
      return;
    }

    // Streaming content uses Pi's current toolcall_* schema, with one id per message.
    if (ev.type === 'message_start' && ev.message?.role === 'assistant') assistantMessageSequence++;
    if (ev.type === 'message_update' && ev.assistantMessageEvent) {
      const live = piLiveUpdate(ev.assistantMessageEvent, iteration.id, assistantMessageSequence);
      if (live) emitLive(build.id, live);
      return;
    }
    if (ev.type === 'tool_execution_update' && ev.partialResult) {
      emitLive(build.id, { type: 'stream_tool_output', iterationId: iteration.id,
        streamId: `${iteration.id}:execution:${ev.toolCallId ?? 'tool'}`, toolName: ev.toolName,
        full: (ev.partialResult.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('\n').slice(-32000) });
      return;
    }

    if (ev.type === 'tool_execution_end') {
      emitLive(build.id, { type: 'stream_tool_end', iterationId: iteration.id,
        streamId: `${iteration.id}:execution:${ev.toolCallId ?? 'tool'}` });
      return;
    }
    if (ev.type !== 'message_end' || !ev.message) return;
    const m = ev.message;

    // --- Assistant message ---
    if (m.role === 'assistant') {
      if (m.usage) {
        tokensUsed += m.usage.totalTokens ?? 0;
        outputTokensUsed += m.usage.output ?? 0;
        if (maxTokensPerIteration > 0 && outputTokensUsed >= maxTokensPerIteration && !tokenCapHit) {
          tokenCapHit = true;
          try {
            child.kill('SIGTERM');
            await emitLog(
              build.id,
              'error',
              `Iteration output-token cap hit (${outputTokensUsed}/${maxTokensPerIteration}). Killed. ` +
                `Whatever the agent had written is preserved in the workspace — resume to continue.`,
              iteration.id,
            );
          } catch {}
        }
        await recordBuildUsage(
          build.id,
          {
            promptTokens: m.usage.input ?? 0,
            completionTokens: m.usage.output ?? 0,
          },
          build.priceSnapshot as PriceSnapshot | null,
        );
      }
      if (m.errorMessage) {
        errorMessage = m.errorMessage;
        providerReportedError = true;
        if (typeof m.httpStatus === 'number') providerHttpStatus = m.httpStatus;
        if (typeof m.errorCode === 'string') providerErrorCode = m.errorCode;
        await emitLog(build.id, 'error', `Pi error: ${m.errorMessage}`, iteration.id);
      }

      const textParts: string[] = [];
      for (const c of m.content ?? []) {
        if (c.type === 'text' && c.text) {
          textParts.push(c.text);
          await emitLog(build.id, 'text', c.text, iteration.id);
        } else if (c.type === 'thinking' && c.thinking) {
          await emitLog(build.id, 'thinking', c.thinking, iteration.id);
        } else if (c.type === 'toolCall') {
          if (c.id) pendingCalls.set(c.id, { name: c.name ?? 'tool', args: c.arguments });
          // Suspend the idle watchdog for the duration of the call — pi goes
          // silent while it runs, and that silence is work, not a stall.
          if (toolBusySince === null) toolBusySince = Date.now();
          const body = piToolCode(c.arguments);
          await emitLog(
            build.id,
            'code',
            `\`\`\`${c.name ?? 'tool'}\n${body}\n\`\`\``,
            iteration.id,
          );
        }
      }
      if (textParts.length) finalAssistantText = textParts.join('\n\n');
      const combined = (m.content ?? [])
        .map((c) => (c.type === 'text' ? c.text ?? '' : c.type === 'thinking' ? `[thinking] ${c.thinking ?? ''}` : `[${c.type}:${c.name ?? ''}] ${JSON.stringify(c.arguments ?? {})}`))
        .join('\n');
      if (combined.trim()) messages.push({ role: 'assistant', content: combined.slice(0, 32000) });
    }

    // --- Tool result ---
    else if (m.role === 'toolResult') {
      const resultText = (m.content ?? []).map((c) => c.text ?? '').join('\n');
      const call = m.toolCallId ? pendingCalls.get(m.toolCallId) : undefined;
      if (m.toolCallId) pendingCalls.delete(m.toolCallId);
      // Last outstanding call returned: resume the idle watchdog, and restart
      // its clock so a long tool doesn't leave it instantly expired.
      if (pendingCalls.size === 0) {
        toolBusySince = null;
        lastOutputAt = Date.now();
      }

      const name = call?.name ?? m.toolName ?? 'tool';
      if (name === 'ask_owner' && ownerWaitSince !== null) {
        deadline.current += Date.now() - ownerWaitSince;
        ownerWaitSince = null;
        toolBusySince = pendingCalls.size ? Date.now() : null;
        lastOutputAt = Date.now();
      }
      const code = summarizeArgs(call?.args);

      actions.push({
        lang: name,
        code,
        stdout: m.isError ? '' : resultText,
        stderr: m.isError ? resultText : '',
        exitCode: m.isError ? 1 : 0,
      });
      await emitLog(
        build.id,
        m.isError ? 'error' : 'output',
        resultText.slice(0, 4000),
        iteration.id,
      );
      messages.push({
        role: 'user',
        content: `[tool:${name}${m.isError ? ' error' : ''}]\n${resultText}`.slice(0, 32000),
      });
    }

    // --- User (just the initial prompt echo — record but don't log) ---
    else if (m.role === 'user') {
      const text = (m.content ?? []).map((c) => c.text ?? '').join('\n');
      if (text) {
        await markInstructionsApplied(build.id, instructionIds(text));
        messages.push({ role: 'user', content: text.slice(0, 32000) });
      }
    }

    // Persist incrementally.
    //
    // This used to swallow every error. It was failing on exactly the same
    // NUL bytes as the end-of-iteration write, which turned a hard error into
    // invisible data truncation for a whole build — the transcript simply
    // stopped growing and nothing said so. Log once per iteration: a repeated
    // failure is the same cause, and 400KB of parameter dump per message would
    // bury the build log.
    await db
      .update(jkaiIterations)
      .set({ messages, tokensUsed, outputTokens: outputTokensUsed })
      .where(eq(jkaiIterations.id, iteration.id))
      .catch((err) => {
        if (incrementalWriteFailed) return;
        incrementalWriteFailed = true;
        void emitLog(
          build.id,
          'error',
          `Could not persist the running transcript: ${describeDbError(err)}. ` +
            `The iteration continues; its message history may be incomplete.`,
          iteration.id,
        );
      });
  }

  // get_messages reconciles a crash between Pi's durable write and our receipt.
  // Only replay unconsumed instructions absent from that transcript.
  void (async () => {
    const stateReply = await rpc.request('get_state');
    const session = stateReply.data as { sessionId?: string; sessionFile?: string };
    const history = await rpc.request('get_messages');
    const stored = (history.data as { messages?: Array<{ role: string; content?: unknown }> }).messages ?? [];
    for (const message of stored) {
      if (message.role === 'user') await markInstructionsApplied(build.id, instructionIds(JSON.stringify(message.content)));
    }
    if (await loadDelivery(build.id)) {
      await mutateDelivery(build.id, 'session_connected', (s) => ({ ...s, stage: 'building',
        session: { ...s.session, id: session.sessionId ?? null, file: session.sessionFile ?? null } }));
    }
    await rpc.request('prompt', { message: userPrompt });
    await deliverPendingInstructions(build.id, sentInstructions);
  })().catch((err) => { errorMessage ??= err.message; child.kill('SIGTERM'); });

  const exitCode = await closed;
  clearInterval(instructionTimer);
  unregisterWorker();
  rpc.close();
  await eventChain;
  if (!agentEnded && !errorMessage && !isStopped()) errorMessage = 'Pi disconnected before completing the turn; its session is preserved.';

  clearInterval(stopTimer);
  clearInterval(idleCheck);
  clearInterval(wallClockCheck);

  if (exitCode !== 0 && !errorMessage) {
    errorMessage = stderrBuf.slice(-2000) || `pi exited with code ${exitCode}`;
    await emitLog(build.id, 'error', `Pi exited non-zero (${exitCode}): ${errorMessage}`, iteration.id);
  }

  const failure = classifyFailure({
    stalled,
    stalledAgeMs,
    wallClockHit,
    tokenCapHit,
    exitCode,
    errorMessage,
    providerReportedError,
    providerHttpStatus,
    providerErrorCode,
    stderrTail: stderrBuf.slice(-2000),
    tokensUsed,
    maxWallClockMs,
  });

  // The server refused the sign-in. Refresh it now — only if the refused token
  // is still the one on disk — and say so in the message, which is what makes
  // `isTransientProviderFailure` retry rather than abort. Before this the run
  // failed, and every retry handed pi the same refused token.
  if (failure && codexAccess && (failure.kind === 'provider_error' || failure.kind === 'nonzero_exit') && isCodexAuthRejection(failure.message, failure.httpStatus)) {
    const renewed = await ensurePiCodexAuth({ rejectedAccess: codexAccess });
    if (renewed.refreshed === 'rejected') {
      failure.message = `${failure.message} ${CODEX_SIGNIN_RENEWED}`;
      await emitLog(build.id, 'system', 'The Codex sign-in was refused; it has been refreshed and the next attempt will use the new one.', iteration.id);
    } else if (renewed.error) {
      await emitLog(build.id, 'error', `The Codex sign-in was refused and could not be refreshed: ${renewed.error}`, iteration.id);
    }
  }

  return {
    actions,
    messages,
    finalAssistantText,
    tokensUsed,
    errorMessage,
    failure,
  };
}

/** Appended to a refused-sign-in failure once the credential is renewed; the
 *  transient patterns match it. */
export const CODEX_SIGNIN_RENEWED = '(Codex sign-in renewed; retry.)';

export interface ClassifyInput {
  stalled: boolean;
  stalledAgeMs: number;
  wallClockHit: boolean;
  tokenCapHit: boolean;
  exitCode: number;
  errorMessage: string | null;
  /**
   * True when `errorMessage` came from pi's `message_end` — i.e. the provider
   * said so — rather than being synthesised from stderr after a non-zero exit.
   * Optional so existing callers and fixtures keep compiling; absent is
   * treated as "we do not know", which falls back to the old exit-code test.
   */
  providerReportedError?: boolean;
  providerHttpStatus: number | undefined;
  providerErrorCode: string | undefined;
  stderrTail: string;
  tokensUsed: number;
  maxWallClockMs: number;
}

/**
 * Lines pi's own extensions write to stderr. They are not provider output, so
 * an HTTP status inside one says nothing about our API key — matching them as
 * auth failures relabelled two watchdog kills as `auth_failed` on 2026-08-07
 * and sent the diagnosis off in the wrong direction for a day.
 */
const EXTENSION_LOG_LINE = /^\s*\[[\w-]+\]\s/;

function stripExtensionLogs(text: string): string {
  return text
    .split('\n')
    .filter((line) => !EXTENSION_LOG_LINE.test(line))
    .join('\n');
}

const BRIDGE_FAILURE = /\[jkai-tools\][^\n]*manifest fetch (failed|error)/i;

/** Pi's own startup refusal, verbatim: `No API key found for openai-codex.` */
const PI_MISSING_LOGIN = /^No API key found for ([\w-]+)/m;

export function classifyFailure(i: ClassifyInput): FailureEnvelope | null {
  const stderrLc = i.stderrTail.toLowerCase();
  // Classify on what the PROVIDER said, not on everything that reached stderr.
  const errLc = stripExtensionLogs(i.errorMessage ?? '').toLowerCase();

  // Budget stops first. Both are deliberate, both preserve the work, and both
  // are continuable — nothing below may steal them and turn a paused build into
  // an aborted one.
  if (i.tokenCapHit) {
    return base('iteration_token_cap',
      `Iteration hit its token ceiling (${i.tokensUsed}). Work so far is preserved in dev/ — the next iteration continues from it.`,
      i);
  }

  if (i.wallClockHit) {
    return base('wall_clock_timeout',
      `Pi exceeded wall-clock cap (${Math.round(i.maxWallClockMs / 1000)}s).`, i);
  }

  // An explicit provider status beats everything below: it came from the API
  // response itself, not from parsing text.
  if (i.providerHttpStatus === 401 || i.providerHttpStatus === 403) {
    return base('auth_failed', i.errorMessage ?? 'Provider rejected the API key.', i);
  }

  // The tool bridge failing is its own diagnosis, and a far more useful one
  // than whatever killed the run afterwards: the agent had no site tools at
  // all. Checked ahead of the text-matched auth guess and the stall, because a
  // tool-less agent flails and flailing is what trips the watchdog.
  //
  // Guarded on there actually being a failure, though. The extension fetches
  // the manifest ONCE at startup and then lets pi carry on regardless, so a
  // single transient blip leaves that line sitting in stderrTail for the rest
  // of the run. Unguarded, this would fail an iteration that went on to finish
  // perfectly well on read/write/edit/bash alone.
  const reallyFailed =
    i.exitCode !== 0 || i.stalled || Boolean(i.errorMessage);
  if (reallyFailed && BRIDGE_FAILURE.test(i.stderrTail)) {
    return base(
      'tooling_unavailable',
      'The jkai tool bridge did not load — the agent ran with NO site tools. ' +
        'Check JKAI_API_URL is reachable from the builder process (it is read once at start, ' +
        'so restart the service after editing .env) and that /api/jkai/tools/manifest is ' +
        'exempted from the auth gate in hooks.server.ts.',
      i,
    );
  }

  // Pi refusing to start for want of a login. Read off raw stderr rather than
  // errorMessage because pi prints this before it opens the JSON stream, so
  // there is no provider output at all — just exit 1 and this line, which the
  // generic branch below would report as the useless `pi exited with code 1`.
  if (reallyFailed && PI_MISSING_LOGIN.test(i.stderrTail)) {
    const provider = i.stderrTail.match(PI_MISSING_LOGIN)?.[1] ?? 'the provider';
    return base(
      'auth_failed',
      provider === 'openai-codex'
        ? 'Pi has no ChatGPT login, so the Codex build never started. Codex builds run on ' +
            "pi's native openai-codex provider, which authenticates from ~/.pi/agent/auth.json — " +
            "a separate login from the bridge's ~/.codex/auth.json. Fix it on the build host: run " +
            '`pi`, then `/login`, and choose ChatGPT Plus/Pro (Codex).'
        : `Pi has no credentials for ${provider} — set its API key on the build host, or pick another model.`,
      i,
    );
  }

  // Auth failure by text match — only on provider output, once extension
  // chatter has been stripped out. Matching raw stderr here is what relabelled
  // two watchdog kills as `auth_failed` on 2026-08-07.
  if (/401|403|unauthorized|forbidden|invalid[\s-]*api[\s-]*key/.test(errLc)) {
    return base('auth_failed',
      i.errorMessage ?? 'Provider rejected the API key.', i);
  }

  // Rate limited
  if (i.providerHttpStatus === 429 || /429|rate[\s_-]*limit/.test(errLc)) {
    return base('rate_limited',
      i.errorMessage ?? 'Provider rate limit hit.', i);
  }

  if (i.stalled) {
    return base('stalled',
      i.tokensUsed > 0
        ? `Pi stream went quiet for ${Math.round(i.stalledAgeMs / 1000)}s mid-flight — the watchdog killed it. This names the watchdog, not the cause: read stderrTail.`
        : `Pi received no response from upstream within ${Math.round(i.stalledAgeMs / 1000)}s.`,
      i);
  }

  // Container missing — look at stderr (docker's own message)
  if (/no such container/.test(stderrLc)) {
    return base('container_missing',
      'Sandbox container disappeared mid-run.', i);
  }

  // A provider error is a provider error whatever pi's exit code turns out to
  // be. This used to require `exitCode === 0`, on the observation that pi
  // reports the error and then exits cleanly — true today, and load-bearing:
  // a Codex `server_is_overloaded` that arrived alongside a non-zero exit would
  // have fallen through to `nonzero_exit`, which `isTransientProviderFailure`
  // rejects, so the build would have aborted on the FIRST blip instead of
  // retrying. Change request #223 survived four of them.
  //
  // The exit code is still what separates the two cases when we do not know
  // who wrote the message: `providerReportedError` is set only where pi's
  // `message_end` carries one. A crash whose stderr merely contains "503" must
  // stay `nonzero_exit`, or the transient patterns would retry it forever.
  const fromProvider = i.providerReportedError ?? i.exitCode === 0;
  if (i.errorMessage && fromProvider) {
    return base('provider_error',
      i.errorMessage, i);
  }

  if (i.exitCode !== 0) {
    return base('nonzero_exit',
      i.errorMessage ?? `pi exited with code ${i.exitCode}`, i);
  }

  // Note: empty_output is NOT classified here — the executor decides that
  // based on actions.length, because pi-runner can't tell "pi did nothing"
  // from "pi legitimately finished with no tool calls".
  return null;
}

function base(kind: FailureKind, message: string, i: ClassifyInput): FailureEnvelope {
  return {
    kind,
    message,
    httpStatus: i.providerHttpStatus,
    providerErrorCode: i.providerErrorCode,
    lastEventAgeMs: i.stalled ? i.stalledAgeMs : undefined,
    tokensBeforeStall: i.stalled ? i.tokensUsed : undefined,
    stderrTail: i.stderrTail || undefined,
    attempts: 1,
  };
}
