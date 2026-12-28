import { spawn } from 'node:child_process';
import { ensureContainerRunning } from '$lib/jkai/sandbox';
import { loadKeys } from '$lib/llm/keys';
import { getOpenRouterApiKey } from '$lib/server/models/settings';
import type { PrincipalClaims } from '$lib/tools/invoke-contract';
import type { ToolResult } from '$lib/tools/registry-internal';

/**
 * Run one workflow code step in the jkai-sandbox container, for SR-Workflows.
 *
 * The Workflows worker runs in a container of its own with no Docker, and
 * giving it the Docker socket would make every workflow root on the server. So
 * it sends the script here, over the tool-invoke lane it already uses for
 * commissions, and gets back what the script printed.
 *
 * The only program started on the host is `docker`, with an argument list and
 * no shell. The script, its input and its files travel on stdin, never in a
 * command, so nothing in them can be read as one and their size is not bounded
 * by the kernel's argument limit.
 */
export const SANDBOX_SCRIPT_OPERATION = '__sandbox_script_v1';
/** What the caller's sealed principal must say it is for. */
export const SANDBOX_SCRIPT_PURPOSE = 'workflow-code-step';

const CONTAINER = 'jkai-sandbox';
const TIMEOUT_SECONDS = 120;
const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;
const FILE_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;

const INTERPRETERS = { javascript: 'node', python: 'python3', bash: 'bash' } as const;
type Language = keyof typeof INTERPRETERS;

/** The keys a step may ask for by name. The values are read here and never cross the wire. */
const PROVIDER_KEYS: Record<string, () => Promise<string | undefined>> = {
  TAVILY_API_KEY: async () => loadKeys().tavilyApiKey || undefined,
  ELEVENLABS_API_KEY: async () => loadKeys().elevenlabsApiKey || undefined,
  OPENROUTER_API_KEY: async () => (await getOpenRouterApiKey().catch(() => undefined)) || undefined,
};

/**
 * Runs inside the container: writes the files to a fresh directory, runs the
 * script there, and removes the directory whatever happened. It enforces the
 * time limit itself because killing the `docker` client on the host leaves the
 * process in the container running.
 */
export const RUNNER = `
import json, os, shutil, signal, subprocess, sys, tempfile
job = json.load(sys.stdin)
work = tempfile.mkdtemp(prefix='code-step-')
code = 1
try:
    for name, text in job['files'].items():
        with open(os.path.join(work, name), 'w', encoding='utf-8') as f:
            f.write(text)
    child = subprocess.Popen(job['argv'], cwd=work, stdin=subprocess.DEVNULL, start_new_session=True)
    try:
        code = child.wait(timeout=job['timeout'])
    except subprocess.TimeoutExpired:
        sys.stderr.write('Stopped: the script ran for more than %d seconds.\\n' % job['timeout'])
        code = 124
    finally:
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
finally:
    shutil.rmtree(work, ignore_errors=True)
sys.exit(code if 0 <= code < 256 else 1)
`;

export interface ScriptJob {
  language: Language;
  entry: string;
  files: Record<string, string>;
  keys: string[];
}

/** Read the call strictly; a string back is why it was refused. */
export function readScriptJob(args: Record<string, unknown>): ScriptJob | string {
  const { language, entry, files, keys = [] } = args;
  if (typeof language !== 'string' || !Object.hasOwn(INTERPRETERS, language)) return 'language must be javascript, python or bash';
  if (!files || typeof files !== 'object' || Array.isArray(files)) return 'files must be an object';
  const entries = Object.entries(files as Record<string, unknown>);
  if (entries.length > 20) return 'too many files';
  let bytes = 0;
  for (const [name, text] of entries) {
    if (!FILE_NAME.test(name)) return `bad file name: ${name.slice(0, 60)}`;
    if (typeof text !== 'string') return `${name} must be text`;
    bytes += Buffer.byteLength(text);
  }
  if (bytes > MAX_INPUT_BYTES) return `the script and its input are over ${MAX_INPUT_BYTES / 1024 / 1024} MB`;
  if (typeof entry !== 'string' || !Object.hasOwn(files, entry)) return 'entry must name one of the files';
  if (!Array.isArray(keys) || keys.some((k) => typeof k !== 'string' || !Object.hasOwn(PROVIDER_KEYS, k))) return 'unknown key name';
  return { language: language as Language, entry, files: files as Record<string, string>, keys: keys as string[] };
}

export interface ScriptResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/** `program` and `prefix` are the docker call in production; the test runs the runner directly. */
export function runScriptJob(
  job: ScriptJob,
  env: Record<string, string>,
  opts: { program?: string; prefix?: string[]; timeoutSeconds?: number } = {},
): Promise<ScriptResult> {
  // `-e NAME` with no value: docker reads it from its own environment, so a
  // key is never on a command line.
  const prefix = opts.prefix ?? ['exec', '-i', ...Object.keys(env).flatMap((name) => ['-e', name]), CONTAINER, 'python3'];
  return new Promise((resolve, reject) => {
    const child = spawn(opts.program ?? 'docker', [...prefix, '-I', '-c', RUNNER], {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let dropped = false;
    // Past the limit the output is discarded, not the process: the runner has
    // to stay alive to stop the script and clean up.
    const take = (into: Buffer[]) => (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) dropped = true;
      else into.push(chunk);
    };
    child.stdout.on('data', take(out));
    child.stderr.on('data', take(err));
    child.on('error', reject);
    child.stdin.on('error', () => {}); // the exit code says what went wrong
    child.on('close', (code) => {
      const stderr = Buffer.concat(err).toString('utf8');
      resolve({
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: dropped ? `${stderr}\nThe script printed more than ${MAX_OUTPUT_BYTES / 1024 / 1024} MB.` : stderr,
        exitCode: dropped ? 1 : (code ?? 1),
      });
    });
    child.stdin.end(
      JSON.stringify({
        files: job.files,
        argv: [INTERPRETERS[job.language], job.entry],
        timeout: opts.timeoutSeconds ?? TIMEOUT_SECONDS,
      }),
    );
  });
}

/**
 * May this call run a script? The owner's service lane, on a real seal (never
 * the unsealed grace mode), made for this purpose: a model that guesses the
 * operation's name in chat carries a chat principal and is refused.
 */
export function mayRunScript(call: { lane: string; sealed: boolean; claims: PrincipalClaims }): boolean {
  return (
    call.lane === 'destructive' &&
    call.sealed &&
    call.claims.principalId === 'owner' &&
    call.claims.via === 'service' &&
    call.claims.purpose === SANDBOX_SCRIPT_PURPOSE
  );
}

export async function invokeSandboxScript(args: Record<string, unknown>): Promise<ToolResult> {
  const job = readScriptJob(args);
  if (typeof job === 'string') return { success: false, error: job };
  const env: Record<string, string> = {};
  for (const name of job.keys) {
    const value = await PROVIDER_KEYS[name]();
    if (value) env[name] = value;
  }
  try {
    await ensureContainerRunning();
    return { success: true, data: await runScriptJob(job, env) };
  } catch (e) {
    console.error('[sandbox-script]', e instanceof Error ? e.message : e);
    return { success: false, error: 'The code sandbox could not be started.' };
  }
}
