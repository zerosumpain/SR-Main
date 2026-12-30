import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ busy: [] as Array<{ title: string; start: string }>, calendar: { available: true, partial: false, error: null as string | null }, fails: false }));

vi.mock('$lib/db', () => {
  const rows = [{ label: 'Gym' }, { label: 'Hill Street Music' }];
  return {
    db: {
      execute: async () => {
        if (h.fails) throw new Error('the graph is down');
        return { rows: [{ name: 'Ada Example', aliases: ['Adie'] }] };
      },
      // The places are awaited as they are; the owner's own entry is asked for with a limit, and is not set.
      select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve(rows), { limit: async () => [] }) }) }),
    },
  };
});
// One entry a day has its own name; a read gives three at most, as the real one gives a hundred.
const MOST = 3;
vi.mock('$lib/calendar/read', () => ({
  readCalendar: vi.fn(async (r: { dateRangeStart: string; dateRangeEnd: string }) => {
    const base = { ...h.calendar, truncated: false, hidden: [] };
    if (!h.busy.length) return { ...base, events: [{ title: 'Piano with Bea' }, { title: 'Dentist', location: 'The Old Forge, 1 Hill Street, London' }] };
    const events = h.busy.filter((e) => e.start >= r.dateRangeStart && e.start < r.dateRangeEnd);
    return { ...base, events: events.slice(0, MOST), truncated: events.length > MOST };
  }),
}));

import { his } from './outside.server';

beforeEach(() => {
  h.calendar = { available: true, partial: false, error: null };
  h.fails = false;
  h.busy = [];
});

describe('the names that stay at home', () => {
  it('are people, named places, diary titles of more than a word and the name of where they are', async () => {
    const out = await his();
    expect(out.people).toEqual(['Ada Example', 'Adie']);
    expect(out.named).toEqual(['Hill Street Music', 'Piano with Bea', 'The Old Forge']);
  });

  it('throws when the graph or any part of the diary cannot be read', async () => {
    h.fails = true;
    await expect(his()).rejects.toThrow();
    h.fails = false;
    h.calendar = { available: true, partial: true, error: null };
    await expect(his()).rejects.toThrow(/diary/);
    h.calendar = { available: false, partial: false, error: 'no' };
    await expect(his()).rejects.toThrow(/diary/);
  });

  it('are read from the whole of a full diary, and one day too full to read stops everything', async () => {
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    h.busy = Array.from({ length: 20 }, (_, i) => ({ title: `Lesson ${i + 1}`, start: day(i * 9 - 60) }));
    expect((await his()).named).toEqual(expect.arrayContaining(h.busy.map((e) => e.title)));
    h.busy = Array.from({ length: 5 }, (_, i) => ({ title: `Lesson ${i + 1}`, start: day(4) }));
    await expect(his()).rejects.toThrow(/diary/);
  });
});
