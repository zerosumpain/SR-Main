import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ calendar: { available: true, partial: false, error: null as string | null }, fails: false }));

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
vi.mock('$lib/calendar/read', () => ({
  readCalendar: vi.fn(async () => ({ ...h.calendar, events: [{ title: 'Piano with Bea' }, { title: 'Dentist', location: 'The Old Forge, 1 Hill Street, London' }], hidden: [] })),
}));

import { his } from './outside.server';

beforeEach(() => {
  h.calendar = { available: true, partial: false, error: null };
  h.fails = false;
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
});
