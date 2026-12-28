import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/jkai/sandbox', () => ({ ensureContainerRunning: vi.fn(async () => {}) }));
vi.mock('$lib/llm/keys', () => ({ loadKeys: () => ({}) }));
vi.mock('$lib/server/models/settings', () => ({ getOpenRouterApiKey: async () => undefined }));

import { mayRunScript, readScriptJob, runScriptJob, type ScriptJob } from './sandbox-script.server';

/** The real runner, started directly instead of through `docker exec`. */
const direct = { program: 'python3', prefix: [] as string[] };
const bash = (code: string, files: Record<string, string> = {}): ScriptJob => ({
  language: 'bash',
  entry: 'main.sh',
  files: { ...files, 'main.sh': code },
  keys: [],
});

describe('the runner', () => {
  it('runs the script beside its files and removes the directory', async () => {
    const r = await runScriptJob(bash('cat input.json; echo; pwd', { 'input.json': '{"n":1}' }), {}, direct);
    expect(r.exitCode).toBe(0);
    const [input, dir] = r.stdout.trim().split('\n');
    expect(input).toBe('{"n":1}');
    expect(dir).toContain('code-step-');
    expect(existsSync(dir)).toBe(false);
  });

  it('carries input far larger than one command argument can be', async () => {
    const big = 'x'.repeat(3_000_000);
    const r = await runScriptJob(bash('wc -c < input.json', { 'input.json': big }), {}, direct);
    expect(Number(r.stdout)).toBe(big.length);
  });

  it('reports a failing script by its exit code and stderr', async () => {
    const r = await runScriptJob(bash('echo boom >&2; exit 3'), {}, direct);
    expect(r).toMatchObject({ exitCode: 3, stderr: 'boom\n' });
  });

  it('stops a script that runs too long, with anything it started', async () => {
    const started = Date.now();
    const r = await runScriptJob(bash('sleep 60 & sleep 60'), {}, { ...direct, timeoutSeconds: 1 });
    expect(r.exitCode).toBe(124);
    expect(r.stderr).toMatch(/more than 1 seconds/);
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  it('fails a script that prints more than the limit', async () => {
    const r = await runScriptJob(bash('head -c 6000000 /dev/zero'), {}, direct);
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toMatch(/more than 5 MB/);
  });

  it('gives a script the keys it was granted', async () => {
    const r = await runScriptJob(bash('printf %s "$TAVILY_API_KEY"'), { TAVILY_API_KEY: 'k' }, direct);
    expect(r.stdout).toBe('k');
  });
});

describe('readScriptJob', () => {
  const ok = { language: 'bash', entry: 'main.sh', files: { 'main.sh': 'true' } };
  it('accepts a plain job', () => expect(readScriptJob(ok)).toMatchObject({ language: 'bash', keys: [] }));
  it.each([
    ['another program', { ...ok, language: 'docker' }],
    ['an inherited property as a language', { ...ok, language: 'constructor' }],
    ['a path in a file name', { ...ok, files: { '../x': '', 'main.sh': '' } }],
    ['an entry that looks like an option', { ...ok, entry: '-c', files: { '-c': '' } }],
    ['an entry that is not one of the files', { ...ok, entry: 'other.sh' }],
    ['a file that is not text', { ...ok, files: { 'main.sh': 1 } }],
    ['any other environment variable', { ...ok, keys: ['DATABASE_URL'] }],
  ])('refuses %s', (_what, args) => expect(typeof readScriptJob(args)).toBe('string'));
});

describe('mayRunScript', () => {
  const call = {
    lane: 'destructive',
    sealed: true,
    claims: { principalId: 'owner', via: 'service', purpose: 'workflow-code-step' } as never,
  };
  it('lets the workflow code step in', () => expect(mayRunScript(call)).toBe(true));
  it.each([
    ['the standard lane', { ...call, lane: 'standard' }],
    ['an unsealed call', { ...call, sealed: false }],
    ['a member', { ...call, claims: { principalId: 'u_a', via: 'service', purpose: 'workflow-code-step' } as never }],
    ['a chat turn', { ...call, claims: { principalId: 'owner', via: 'session', purpose: 'workflow-code-step' } as never }],
    ['another kind of service call', { ...call, claims: { principalId: 'owner', via: 'service', purpose: 'unlabelled' } as never }],
  ])('refuses %s', (_who, c) => expect(mayRunScript(c)).toBe(false));
});
