import { describe, expect, it, vi } from 'vitest';
vi.mock('$lib/db', () => ({ db: {} }));
import { startsAgain, toWatch } from '$lib/jkai/quotas';
import { quotasFrom, type Readings } from './quotas.server';

const NOW = Date.parse('2027-03-10T12:00:00Z');
const HOUR = 3_600_000;
const window = (usedPercent: number, windowSeconds: number) => ({ usedPercent, windowSeconds, resetAt: NOW + HOUR });
const readings = (over: Partial<Readings> = {}): Readings => ({
  chatgpt: { planType: 'plus', windows: [window(69, 18_000), window(27, 604_800)], headline: null, limitReached: false, creditBalanceUsd: null, fetchedAt: NOW },
  own: { chatgpt: { week: { used: 27, ours: 3, resetAt: null }, today: { ours: 2.5, cap: 10 }, window: null, stopped: null, perLook: null } },
  go: { configured: false, usage: null, problem: null },
  credit: { remainingUsd: 20 },
  spent: { todayUsd: 0.5, weekUsd: 7 },
  brave: { used: 40 },
  tavily: { used: 500, limit: 1_000 },
  voice: 'none',
  machines: [{ name: 'box', at: { cpus: 4, load: [9, 2, 1], mem: { totalMb: 8_000, availableMb: 4_096, usedPct: 49 }, disk: { mount: '/', totalGb: 200, freeGb: 100, usedPct: 50 } } }],
  work: { conversations: 0, workflows: 0 },
  ...over,
});
const rows = (r: Readings) => Object.fromEntries(quotasFrom(r, NOW).groups.flatMap((g) => g.rows).map((x) => [x.name, x]));

describe('what is left', () => {
  it('names every limit, and puts the nearest ChatGPT window on the bar', () => {
    const q = quotasFrom(readings(), NOW);
    expect(q.groups.map((g) => g.name)).toEqual(['Thinking', 'Money', 'Searches and voice', 'Machines', 'At work now']);
    expect([q.left, q.missing, toWatch(q)]).toEqual([31, [], []]);
    const by = rows(readings());
    expect(by['ChatGPT, 5 hours']).toMatchObject({ used: 69, left: '31% left', resetAt: NOW + HOUR });
    expect(by['ChatGPT, this week'].left).toBe('73% left');
    expect(by['jkai’s own looks, today']).toMatchObject({ used: 25, left: '75% left', note: 'It may use 10% of the week in a day' });
    expect(by['OpenRouter credit'].note).toBe('About 20 days at this week’s pace');
    expect(by['Brave searches, free']).toMatchObject({ left: '860 of 900 left', resetAt: Date.UTC(2027, 3, 1) });
    expect(by['box'].parts?.map((p) => `${p.name}: ${p.left}`)).toEqual(['Disk: 100 GB free', 'Memory: 4.0 GB free', 'Processor: 50% busy']);
    expect(by['Nothing just now']).toBeTruthy();
  });

  it('says what is close to its limit, or past it', () => {
    const r = readings({
      tavily: { used: 1_316, limit: 1_000 },
      credit: { remainingUsd: 3 },
      own: { chatgpt: { week: { used: 27, ours: 10, resetAt: null }, today: { ours: 10, cap: 10 }, window: null, stopped: 'daily cap reached', perLook: null } },
      machines: [{ name: 'box', at: { cpus: 2, load: [0, 5, 0], mem: null, disk: { mount: '/', totalGb: 200, freeGb: 9.4, usedPct: 95 } } }],
      work: { conversations: 1, workflows: 2 },
    });
    expect(toWatch(quotasFrom(r, NOW))).toEqual(['jkai’s own looks, today', 'OpenRouter credit', 'Tavily searches, free', 'box disk', 'box processor']);
    const by = rows(r);
    expect(by['Tavily searches, free']).toMatchObject({ used: 100, left: '316 over the 1,000', tone: 'out' });
    expect(by['jkai’s own looks, today'].note).toBe('Resting: daily cap reached');
    expect(by['1 conversation being answered, 2 workflows running']).toBeTruthy();
  });

  it('names what did not answer, and never calls it nought or full', () => {
    const q = quotasFrom(readings({ chatgpt: null, go: { configured: true, usage: null, problem: 'x' }, credit: null, machines: [{ name: 'box', at: null }] }), NOW);
    expect(q.left).toBeNull();
    expect(q.missing).toEqual(['ChatGPT’s allowance', 'OpenCode Go', 'OpenRouter’s credit', 'box']);
    expect(q.groups.map((g) => g.name)).not.toContain('Machines');
    // His ChatGPT week could not be read, so jkai's part of it is not known either.
    expect(rows(readings({ own: { chatgpt: { week: null, today: { ours: 0, cap: 10 }, window: null, stopped: null, perLook: null } } }))['jkai’s own looks, today']).toBeUndefined();
  });
});

describe('when it starts again', () => {
  it.each([[0.2, 'any moment'], [1, 'in 1 minute'], [25, 'in 25 minutes'], [240, 'in 4 hours'], [60 * 24 * 3, 'on Saturday at'], [60 * 24 * 22, 'on 1 April']])('%s minutes', (minutes, words) => {
    expect(startsAgain(NOW + minutes * 60_000, NOW)).toContain(`Starts again ${words}`);
  });
  it('says nothing where nobody said', () => expect(startsAgain(null, NOW)).toBeNull());
});
