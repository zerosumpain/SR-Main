import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Hold and the news desk: the wires are still read, and the summary, which is thinking, waits. */
const h = vi.hoisted(() => ({ held: false, recorded: 0, read: vi.fn(async () => ({ brief: { headlines: [1], threads: [] }, judged: 0 })) }));
vi.mock('$lib/brain/hold.server', () => ({ isHeld: async () => h.held }));
vi.mock('$lib/news/brief', () => ({ briefSlotAt: () => 'today-1' }));
vi.mock('$lib/news/brief.server', () => ({ loadBriefState: async () => ({ brief: null, slot: null }), saveBriefState: async () => {}, readTheNews: h.read }));
vi.mock('$lib/news/sources', () => ({ getNewsFeed: async () => ({ stories: [], sources: [] }) }));
vi.mock('$lib/news/store', () => ({ recordStories: async () => void h.recorded++ }));

const { newsPulse } = await import('./news-pulse');
const run = (asked = false) => newsPulse.run({ now: Date.now(), config: {}, asked } as unknown as Parameters<typeof newsPulse.run>[0]);

beforeEach(() => {
  h.recorded = 0;
  h.read.mockClear();
});

describe('the news desk while held', () => {
  it('writes the summary when it is due and nothing is held', async () => {
    h.held = false;
    await run();
    expect(h.read).toHaveBeenCalledTimes(1);
  });

  it('keeps the readings and leaves the summary, unless he asked for it', async () => {
    h.held = true;
    expect((await run()).outcome).toBe('ok');
    expect([h.recorded, h.read.mock.calls.length]).toEqual([1, 0]);
    await run(true);
    expect(h.read).toHaveBeenCalledTimes(1);
  });
});
