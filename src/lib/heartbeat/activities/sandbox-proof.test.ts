import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ notify: vi.fn(async (_input: Record<string, unknown>) => ({ raised: true })), read: vi.fn() }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: h.notify }));
vi.mock('node:fs/promises', () => ({ default: { readFile: h.read }, readFile: h.read }));

import { sandboxProof } from './sandbox-proof';

const now = Date.parse('2026-12-22T12:00:00Z');
const ctx = { now, config: {}, action: {} as never };
const proof = (status: string, minutesAgo = 1) =>
  h.read.mockResolvedValue(JSON.stringify({ sha: 'abcdef0123456789', status, at: new Date(now - minutesAgo * 60_000).toISOString() }));

beforeEach(() => vi.clearAllMocks());

describe('sandbox-proof', () => {
  it('tells the owner about a failed proof once a day, not once a release', async () => {
    proof('failed');
    await expect(sandboxProof.run(ctx)).resolves.toMatchObject({ outcome: 'ok', details: { raised: true } });
    expect(h.notify).toHaveBeenCalledOnce();
    expect(h.notify.mock.calls[0][0]).toMatchObject({ category: 'deploy', dedupeKey: 'sandbox-proof', minIntervalSeconds: 86_400 });
  });

  it('says nothing about one that passed or is still going', async () => {
    proof('passed', 600);
    await expect(sandboxProof.run(ctx)).resolves.toMatchObject({ outcome: 'ok' });
    proof('running', 5);
    await expect(sandboxProof.run(ctx)).resolves.toMatchObject({ outcome: 'ok' });
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('treats one that never finished as failed', async () => {
    proof('running', 45);
    await sandboxProof.run(ctx);
    expect(h.notify).toHaveBeenCalledOnce();
  });

  it('skips a host with no sandbox, and reports an unreadable result', async () => {
    h.read.mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }));
    await expect(sandboxProof.run(ctx)).resolves.toMatchObject({ outcome: 'skipped' });
    h.read.mockResolvedValue('{"sha":');
    await expect(sandboxProof.run(ctx)).resolves.toMatchObject({ outcome: 'error' });
    expect(h.notify).not.toHaveBeenCalled();
  });
});
