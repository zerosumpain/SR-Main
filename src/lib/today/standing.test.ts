import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buyFound, STANDING_LIMIT, toStanding, watchFound, type StandingItem } from './standing';

const h = vi.hoisted(() => ({
  results: [] as unknown[][],
  wishes: [] as unknown[],
  offers: [] as unknown[],
  monitors: [] as unknown[],
  listMonitors: vi.fn(),
}));
vi.mock('$lib/db', () => {
  const chain = () => {
    const c: Record<string, unknown> = {};
    for (const k of ['from', 'innerJoin', 'where', 'orderBy']) c[k] = () => c;
    c.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(h.results.shift() ?? []).then(ok, no);
    return c;
  };
  return { db: { select: chain, selectDistinctOn: chain } };
});
vi.mock('$lib/brain/hold.server', () => ({ readHold: async () => ({ on: false, at: null }) }));
vi.mock('$lib/monitors/monitors.server', () => ({ listMonitors: h.listMonitors }));
vi.mock('$lib/server/models/settings', () => ({ getSetting: async () => true }));
vi.mock('$lib/wishlist/store.server', () => ({ listItems: async () => h.wishes, listOffers: async () => h.offers }));
vi.mock('$lib/wishlist/sweep.server', () => ({ rankOffers: (o: unknown[]) => o }));
vi.mock('$lib/workflows-client/day.server', () => ({ countedWorkflows: () => undefined }));

const { loadStanding } = await import('./standing.server');

const now = new Date('2026-12-27T12:00:00Z');
const item = (id: string, p: Partial<StandingItem> = {}): StandingItem => ({
  id, kind: 'watch', title: id, state: 'on', nextAt: null, lastAt: null, found: null, href: '/x', ...p,
});

describe('the order and the cap', () => {
  it('puts failed first, then the soonest next, with no next time last', () => {
    const out = toStanding([
      item('never'),
      item('later', { nextAt: '2026-12-28T09:00:00Z' }),
      item('soon', { nextAt: '2026-12-27T13:00:00Z' }),
      item('broke', { state: 'failed', nextAt: '2026-12-30T09:00:00Z' }),
    ]);
    expect(out.items.map((i) => i.id)).toEqual(['broke', 'soon', 'later', 'never']);
    expect(out).toMatchObject({ more: 0, href: '/jkai/daydreams/watches' });
  });

  it('sends twelve and counts the rest', () => {
    const out = toStanding(Array.from({ length: STANDING_LIMIT + 3 }, (_, n) => item(`w${n}`)));
    expect(out.items).toHaveLength(12);
    expect(out.more).toBe(3);
  });
});

describe('the found phrase', () => {
  const offer = (verdict: string, pricePence: number, perPerson?: boolean) => ({ verdict, pricePence, perPerson });
  it('says how many meet every ask and the cheapest', () => {
    expect(buyFound('hunt', [offer('match', 99900), offer('match', 94900), offer('near', 100)])).toBe('2 matches, from £949');
    expect(buyFound('hunt', [offer('match', 40050, true)])).toBe('1 match, at £400.50 a person');
    expect(buyFound('track', [offer('match', 29900)])).toBe('Now £299');
    expect(buyFound('hunt', [offer('possible', 1)])).toBeNull();
  });

  it('says when a watch last turned something up', () => {
    const hit = (at: string) => ({ at, newCount: 3 });
    expect(watchFound(hit('2026-12-27T08:00:00Z'), now)).toBe('3 new today');
    expect(watchFound(hit('2026-12-26T08:00:00Z'), now)).toBe('3 new yesterday');
    expect(watchFound(hit('2026-12-22T08:00:00Z'), now)).toBe('3 new on Tuesday');
    expect(watchFound(hit('2026-11-04T08:00:00Z'), now)).toBe('3 new on 4 Nov');
    expect(watchFound(undefined, now)).toBeNull();
  });
});

describe('loadStanding', () => {
  beforeEach(() => {
    h.offers = [];
    h.wishes = [
      { id: 'w_1', kind: 'hunt', status: 'watching', title: 'A telly', lastCheckedAt: '2026-12-27T10:00:00Z', lastError: null, deadline: null },
      { id: 'w_2', kind: 'hunt', status: 'bought', title: 'A kettle' },
    ];
    h.listMonitors.mockResolvedValue([
      { workflowId: 'wf-watch', description: 'term dates', enabled: true, lastStatus: 'completed', nextRunAt: '2026-12-27T18:00:00.000Z', lastRunAt: null, hits: [] },
    ]);
    const schedule = (id: string, name: string) => ({ id, name, description: null, next: new Date('2026-12-28T07:00:00Z'), last: null });
    // In the order the queries are made: schedules, the looks, then the latest runs.
    h.results = [
      [schedule('wf-watch', 'canvas:term-dates'), schedule('wf-brief', 'canvas:morning-brief'), schedule('wf-brief', 'canvas:morning-brief')],
      [{ status: 'active', nextRunAt: new Date('2026-12-27T12:30:00Z'), lastRunAt: null, activeHoursStart: null, activeHoursEnd: null, activeHoursTz: null }],
      [{ workflowId: 'wf-brief', status: 'failed' }],
    ];
  });

  it('lists each thing once: a watch is not listed again as a workflow', async () => {
    const out = await loadStanding(now);
    expect(out.items.map((i) => [i.kind, i.id, i.state])).toEqual([
      ['workflow', 'wf-brief', 'failed'],
      ['look', 'daydream-looks', 'on'],
      ['buy', 'w_1', 'on'],
      ['watch', 'wf-watch', 'on'],
    ]);
    expect(out.items.find((i) => i.kind === 'buy')?.href).toBe('/jkai/daydreams/watches#w_1');
    expect(h.listMonitors).toHaveBeenCalledWith({ readOnly: true });
  });

  it('fails whole when one read does', async () => {
    h.listMonitors.mockRejectedValue(new Error('down'));
    await expect(loadStanding(now)).rejects.toThrow('down');
  });
});
