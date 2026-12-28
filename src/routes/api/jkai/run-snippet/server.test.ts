import { beforeEach, describe, expect, it, vi } from 'vitest';

const docker = vi.hoisted(() => ({ exec: vi.fn(async (_cmd: string) => ({ stdout: 'from docker', stderr: '', exitCode: 0 })) }));
vi.mock('$lib/jkai/sandbox', () => ({
  ensureContainerRunning: async () => {},
  execInContainer: docker.exec,
  writeFileInContainer: async () => ({ stdout: '', stderr: '', exitCode: 0 }),
}));

import { POST } from './+server';

const runner = vi.fn();
vi.stubGlobal('fetch', runner);
const call = async (body: unknown) => {
  const res = (await POST({ request: new Request('http://x', { method: 'POST', body: JSON.stringify(body) }) } as never)) as Response;
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  runner.mockReset();
  docker.exec.mockClear();
});

describe('POST /api/jkai/run-snippet', () => {
  it('runs the snippet in the code runner, with no keys', async () => {
    runner.mockResolvedValue(Response.json({ stdout: '3\n', stderr: '', exitCode: 0 }));
    const r = await call({ code: 'console.log(3)', runtime: 'node' });
    expect(r).toMatchObject({ status: 200, body: { stdout: '3\n', exitCode: 0, runtime: 'node', truncated: false } });
    expect(JSON.parse(runner.mock.calls[0][1].body)).toEqual({ language: 'javascript', entry: 'snippet.mjs', files: { 'snippet.mjs': 'console.log(3)' } });
    expect(docker.exec).not.toHaveBeenCalled();
  });

  it('uses the sandbox container where no runner is listening', async () => {
    runner.mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }));
    expect((await call({ code: 'echo 1', runtime: 'bash' })).body.stdout).toBe('from docker');
  });

  it('does not run a snippet twice when the runner fails part way', async () => {
    runner.mockRejectedValue(new TypeError('fetch failed'));
    expect((await call({ code: 'echo 1', runtime: 'bash' })).status).toBe(503);
    expect(docker.exec).not.toHaveBeenCalled();
  });
});
