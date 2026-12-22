import { beforeEach, describe, expect, it, vi } from 'vitest';

const isOwnerRequest = vi.fn();
const loadAttention = vi.fn();
vi.mock('$lib/server/owner', () => ({ isOwnerRequest }));
vi.mock('./overview.server', () => ({ loadAttention }));

const { load } = await import('./+layout.server');
const run = async (path = '/admin/access') =>
  (await load({ url: new URL(`http://x${path}`) } as Parameters<typeof load>[0])) as { menuMarks: Promise<unknown> | null };

const later = <T>(value: T, ms: number) => new Promise<T>((r) => setTimeout(r, ms, value));

describe('the marks in the admin menu', () => {
  beforeEach(() => vi.clearAllMocks());

  it('are not read, or sent, for anyone but the owner', async () => {
    isOwnerRequest.mockResolvedValue(false);
    expect(await run()).toEqual({ menuMarks: null });
    expect(loadAttention).not.toHaveBeenCalled();
  });

  it('reach the owner, and a failure leaves the page standing', async () => {
    isOwnerRequest.mockResolvedValue(true);
    loadAttention.mockResolvedValueOnce({ '/admin/access': { count: 1, tone: 'action' } });
    expect(await (await run()).menuMarks).toEqual({ '/admin/access': { count: 1, tone: 'action' } });
    // A slow reading does not hold the page up; it follows.
    loadAttention.mockReturnValueOnce(later({}, 250));
    const slow = await run();
    expect(slow.menuMarks).toBeInstanceOf(Promise);
    expect(await slow.menuMarks).toEqual({});
    loadAttention.mockRejectedValueOnce(new Error('down'));
    expect(await (await run('/admin')).menuMarks).toBeNull();
    expect(loadAttention.mock.calls).toEqual([[false], [false], [true]]);
  });
});
