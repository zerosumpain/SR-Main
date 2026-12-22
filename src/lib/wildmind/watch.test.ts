import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnerDeath, OwnerPulse } from './owner';
import { PulseSchema } from './owner';
import { pulse as reply } from './replies.fixture';
import { blank, deathKey, deathWords, discoveryDue, discoveryWords, ledgerId, localTime, parseMemory, pulseQuery, sortDeaths, windowSays, type Memory } from './watch';

vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: vi.fn() }));
vi.mock('./owner.server', () => ({ ownerLaneOpen: () => false, readOwner: vi.fn() }));
const { check } = await import('./watch.server');
type Deps = Parameters<typeof check>[1];

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** Six o'clock on a winter evening in London, which is also UTC. */
const SIX = Date.parse('2026-12-22T18:00:00Z');

const death = (extra: Partial<OwnerDeath> = {}): OwnerDeath => ({
  id: 'g28-401:main', life: 28, who: 'main', name: 'JKai', how: 'died', day: 4310, days: 4310.4, cause: 'cold', words: 'the cold', at: SIX,
  record: true, best: { life: 2, days: 2356.3 }, after: null, ...extra,
});
const PULSE = PulseSchema.parse(reply);
const pulseOf = (extra: Partial<OwnerPulse> = {}): OwnerPulse => ({ ...PULSE, deaths: [], discovery: null, ...extra });
const life = (n: number): OwnerPulse['life'] => ({ id: `g${n}-401`, n, days: 10, state: 'alive', stopped: false, bornAt: 0, record: false, best: null });

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('what a death says', () => {
  it('names who, the cause, the day and whether it was the record', () => {
    expect(deathWords(death())).toEqual({ title: 'JKai has died', body: 'Day 4,310, of the cold. The longest life yet. The record before it was 2,356 days.' });
    expect(deathWords(death({ who: 'companion', name: 'Wren', day: 33, words: 'hunger', record: false, best: { life: 28, days: 4310.4 } }))).toEqual({
      title: 'Wren has died', body: 'Day 33, of hunger. The record is still 4,310 days.',
    });
  });
  it('says so when the valley named no cause, and when the other had gone first', () => {
    expect(deathWords(death({ words: null, best: null })).body).toBe('Day 4,310, of a cause the valley does not know.');
    expect(deathWords(death({ after: 'Wren', best: null })).body).toBe('Day 4,310, of the cold, after Wren.');
  });
  it('one who left for good ends a life too, and did not die', () => {
    expect(deathWords(death({ how: 'left', words: 'left the valley', record: false, day: 56 }))).toEqual({ title: 'JKai has left the valley', body: 'Day 56. The record is still 2,356 days.' });
  });
  it('manages without a day, and owns up to the ones that did not ring', () => {
    expect(deathWords(death({ day: null, days: null, best: null })).body).toBe('Of the cold.');
    expect(deathWords(death({ best: null }), 1).body).toBe('Day 4,310, of the cold. One more death before this is in your alerts, from while the valley could not be reached.');
    expect(deathWords(death({ best: null }), 4).body).toContain('4 more deaths before this are in your alerts');
  });
});

describe('what a discovery says', () => {
  const found = PULSE.discovery!;
  const said = (extra: object, count = found.count, from = SIX - DAY) => discoveryWords({ count, best: { ...found.best!, ...extra } }, new Date(from).toISOString(), new Date(SIX));

  it('who made it, what it is, and the most there is to tell of it', () => {
    expect(said({})).toEqual({ title: 'New from JKai: Reed fish net', body: 'Cut the time on food from 3.1 hours to 45 minutes a day. The best of 7 new things today.' });
    expect(said({ by: null, because: null }, 1)).toEqual({ title: 'New from the valley: Reed fish net', body: 'Catches fish: each try has a 40% chance.' });
  });
  it('says since when, if no note went out yesterday', () => {
    expect(windowSays(new Date(SIX - DAY).toISOString(), new Date(SIX))).toBe('today');
    expect(windowSays(new Date(SIX - 3 * DAY).toISOString(), new Date(SIX))).toBe('since Saturday');
    expect(windowSays(new Date(SIX - 20 * DAY).toISOString(), new Date(SIX))).toBe('since 2 December');
  });
});

describe('when the discovery is told', () => {
  const memory = (day: string | null): Memory => ({ ...blank(new Date(SIX - DAY)), discovery: { life: 'g1-401', minute: 5, at: new Date(SIX - DAY).toISOString(), day } });
  const at = (iso: string) => new Date(iso);

  it('from six in the evening in London, on the quarter hour, until ten', () => {
    for (const [iso, due] of [['17:59', false], ['18:00', true], ['18:07', false], ['18:15', true], ['21:45', true], ['22:00', false]] as const) expect(discoveryDue(memory('2026-12-21'), at(`2026-12-22T${iso}:00Z`)), iso).toBe(due);
    // Summer time: six in London is five by UTC.
    expect(localTime(at('2026-07-01T17:00:00Z'))).toEqual({ day: '2026-07-01', hour: 18, minute: 0 });
    expect(discoveryDue(memory(null), at('2026-07-01T17:00:00Z'))).toBe(true);
    expect(discoveryDue(memory(null), at('2026-07-01T18:00:00Z'))).toBe(true);
    expect(discoveryDue(memory(null), at('2026-07-01T21:00:00Z'))).toBe(false);
  });
  it('once a day, and not before the valley has answered at all', () => {
    expect(discoveryDue(memory('2026-12-22'), at('2026-12-22T18:00:00Z'))).toBe(false);
    expect(discoveryDue(blank(at('2026-12-22T17:00:00Z')), at('2026-12-22T18:00:00Z'))).toBe(false);
  });
  it('asks the valley to work it out only then', () => {
    expect(pulseQuery({ ...memory(null), life: 28 }, false).toString()).toBe('from=28');
    expect(pulseQuery({ ...memory(null), life: 28 }, true).toString()).toBe('from=28&life=g1-401&since=5');
    expect(pulseQuery(blank(at('2026-12-22T17:00:00Z')), true).toString()).toBe('');
  });
});

describe('what it remembers', () => {
  it('reads back what it wrote, and refuses what it did not', () => {
    const m: Memory = { v: 1, since: new Date(SIX).toISOString(), life: 28, deaths: [{ id: 'g27-401:main', at: SIX, n: 0 }], discovery: { life: 'g28-401', minute: 9.5, at: new Date(SIX).toISOString(), day: '2026-12-22' } };
    expect(parseMemory(JSON.parse(JSON.stringify(m)))).toEqual(m);
    for (const bad of [null, 'x', {}, { ...m, v: 2 }, { ...m, since: 'yesterday' }]) expect(parseMemory(bad)).toBeNull();
    expect(parseMemory({ ...m, deaths: [{ id: 5 }, m.deaths[0]], life: 'x', discovery: {} })).toEqual({ ...m, life: null, discovery: null });
  });
  it('makes one ledger row of one death, in the shape of a UUID', () => {
    const key = deathKey({ id: 'g28-401:main', at: SIX, n: 0 });
    expect(ledgerId(key)).toBe(ledgerId('death:g28-401:main'));
    expect(ledgerId(key)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(ledgerId(deathKey({ id: 'g28-401:main', at: SIX, n: 1 }))).not.toBe(ledgerId(key));
  });
  it('sets aside what happened before it was switched on, even found later', () => {
    const memory = blank(new Date(SIX));
    const { due, before } = sortDeaths(memory, pulseOf({ deaths: [death({ id: 'new', at: SIX + MIN }), death({ id: 'running', at: null }), death({ id: 'old', at: SIX - MIN })] }));
    expect(due.map((d) => d.dealt.id)).toEqual(['new']);
    expect(before.map((d) => d.id)).toEqual(['old', 'running']);
    // Once the valley has answered, somebody dead in a life still running is news.
    const later = sortDeaths({ ...memory, discovery: { life: 'x', minute: 1, at: memory.since, day: null } }, pulseOf({ deaths: [death({ id: 'running', at: null })] }));
    expect(later.due.map((d) => d.dealt.id)).toEqual(['running']);
  });
  it('one id is one death across a crash, and two when an older save lived to the same life again', () => {
    const memory: Memory = { ...blank(new Date(SIX - DAY)), deaths: [{ id: 'g28-401:main', at: SIX, n: 0 }] };
    expect(sortDeaths(memory, pulseOf({ deaths: [death({ at: SIX + 4 * MIN })] })).due).toEqual([]);
    expect(sortDeaths(memory, pulseOf({ deaths: [death({ at: SIX + 2 * DAY })] })).due.map((d) => d.dealt)).toEqual([{ id: 'g28-401:main', at: SIX + 2 * DAY, n: 1 }]);
  });
});

/** A ledger and a memory as the real ones behave, with nothing going wrong until told to. */
function world(pulse: (q: URLSearchParams) => OwnerPulse | null) {
  const rows = new Map<string, { key: string; title: string; body: string; severity?: string; url?: string | null }>();
  let kept: string | null = null;
  const deps: Deps = {
    async read(now) {
      kept ??= JSON.stringify(blank(now));
      return parseMemory(JSON.parse(kept))!;
    },
    async write(m) { kept = JSON.stringify(m); },
    async pulse(q) { return pulse(q); },
    async tell(key, words, rest) {
      const id = ledgerId(key);
      if (rows.has(id)) return 'before';
      rows.set(id, { key, ...words, severity: rest.severity, url: rest.url });
      return 'now';
    },
  };
  return { deps, rows, told: () => [...rows.values()], memory: () => (kept === null ? null : parseMemory(JSON.parse(kept))), put: (m: string | null) => { kept = m; }, raw: () => kept };
}

describe('one check', () => {
  const T = SIX - 5 * HOUR; // 13:00, well before the discovery's hour.
  const at = (ms: number) => new Date(T + ms);

  it('writes down when it was switched on, and tells nothing of what is already over', async () => {
    let answer: OwnerPulse | null = null;
    const w = world(() => answer);
    expect(await check(at(0), w.deps)).toEqual({ state: 'offline', deaths: [], discovery: null });
    expect(w.memory()).toMatchObject({ since: at(0).toISOString(), life: null });
    answer = pulseOf({ life: life(28), deaths: [death({ id: 'g27-401:main', at: T - DAY })] });
    await check(at(MIN), w.deps);
    expect(w.told()).toEqual([]);
    expect(w.memory()).toMatchObject({ life: 28, deaths: [{ id: 'g27-401:main' }] });
  });

  it('tells of a death that came between switching on and the first answer', async () => {
    let answer: OwnerPulse | null = null;
    const w = world(() => answer);
    await check(at(0), w.deps);
    answer = pulseOf({ life: life(29), deaths: [death({ at: T + HOUR }), death({ id: 'g27-401:main', at: T - DAY })] });
    expect((await check(at(3 * HOUR), w.deps)).deaths).toEqual(['g28-401:main']);
    expect(w.told()).toEqual([{ key: 'death:g28-401:main', title: 'JKai has died', body: 'Day 4,310, of the cold. The longest life yet. The record before it was 2,356 days.', severity: 'alert', url: 'sr://wildmind/stats' }]);
  });

  it('asks for every death since the life last seen, and does not move past one it could not tell', async () => {
    const asked: string[] = [];
    let answer = pulseOf({ life: life(28) }), down = false;
    const w = world((q) => { asked.push(q.toString()); return answer; });
    const tell = w.deps.tell;
    w.deps.tell = async (...a) => (down ? null : tell(...a));
    await check(at(0), w.deps);
    answer = pulseOf({ life: life(29), deaths: [death({ at: T + MIN })] });
    down = true;
    await check(at(2 * MIN), w.deps);
    expect(w.memory()!.life).toBe(28);
    down = false;
    await check(at(3 * MIN), w.deps);
    expect(w.told()).toHaveLength(1);
    await check(at(4 * MIN), w.deps);
    expect(asked).toEqual(['', 'from=28', 'from=28', 'from=29']);
    expect(w.told()).toHaveLength(1);
  });

  it('asks again from the start when the lives are being counted afresh', async () => {
    const asked: string[] = [];
    let answer = pulseOf({ life: life(28) });
    const w = world((q) => { asked.push(q.toString()); return q.has('from') && answer.life.n === 3 ? { ...answer, deaths: [] } : answer; });
    await check(at(0), w.deps);
    answer = pulseOf({ life: life(3), deaths: [death({ id: 'g2-401:companion', name: 'Wren', at: T + HOUR })] });
    expect((await check(at(2 * HOUR), w.deps)).deaths).toEqual(['g2-401:companion']);
    expect(asked).toEqual(['', 'from=28', '']);
  });

  it('after a long outage the newest three ring and the rest go to the inbox, one row each', async () => {
    let answer = pulseOf({ life: life(28) });
    const w = world(() => answer);
    await check(at(0), w.deps);
    answer = pulseOf({ life: life(33), deaths: [32, 31, 30, 29, 28].map((n) => death({ id: `g${n}-401:main`, life: n, at: T + (n - 27) * HOUR, best: null })) });
    await check(at(6 * HOUR + MIN), w.deps);
    expect(w.told().map((r) => [r.key, r.severity])).toEqual([['death:g28-401:main', 'info'], ['death:g29-401:main', 'info'], ['death:g30-401:main', 'alert'], ['death:g31-401:main', 'alert'], ['death:g32-401:main', 'alert']]);
    expect(w.told().map((r) => r.body.includes('2 more deaths before this'))).toEqual([false, false, false, false, true]);
  });

  it('tells the best of the day once, counts the next from there, and says nothing when there is nothing', async () => {
    const asked: string[] = [];
    let found: OwnerPulse['discovery'] = { count: 0, best: null };
    const w = world((q) => { asked.push(q.toString()); return pulseOf({ life: life(28), minute: 1000 + asked.length, discovery: q.has('since') ? found : null }); });
    await check(at(0), w.deps);
    const six = (ms: number) => new Date(SIX + ms);
    expect((await check(six(0), w.deps)).discovery).toBeNull();
    expect(w.told()).toEqual([]);
    found = PULSE.discovery;
    expect((await check(six(15 * MIN), w.deps)).discovery).toBe('fish_net');
    expect(w.told()).toEqual([{ key: 'discovery:2026-12-22', title: 'New from JKai: Reed fish net', body: 'Cut the time on food from 3.1 hours to 45 minutes a day. The best of 7 new things today.', severity: 'info', url: 'sr://wildmind/invention?id=fish_net' }]);
    await check(six(30 * MIN), w.deps);
    await check(six(DAY), w.deps);
    expect(asked).toEqual(['', 'from=28&life=g28-401&since=1001', 'from=28&life=g28-401&since=1001', 'from=28', 'from=28&life=g28-401&since=1003']);
    expect(w.told().map((r) => r.key)).toEqual(['discovery:2026-12-22', 'discovery:2026-12-23']);
  });
});

// ---------------------------------------------------------------- everything at once

/** Small, seeded and good enough: a failing run names its seed. */
function dice(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A day and a half of a valley where people die every few hours, watched by a
 * process that is killed at any point of a check, sometimes with a second one
 * beside it, through outages of the valley and of the ledger. Some deaths are
 * lost by the valley in a crash and happen again minutes later.
 */
async function ordeal(seed: number) {
  const rnd = dice(seed), start = Date.parse('2026-12-20T00:00:00Z') + Math.floor(rnd() * DAY), end = start + 1.5 * DAY, on = start + 6 * HOUR + Math.floor(rnd() * 3 * HOUR);
  const between = (a: number, b: number) => a + rnd() * (b - a);

  type Life = { n: number; from: number; ends: number; who: 'main' | 'companion'; again: number | null };
  const lives: Life[] = [];
  for (let t = start, n = 1; t < end; n++) {
    const ends = t + Math.floor(between(0.4, 5) * HOUR);
    const again = rnd() < 0.25 ? ends + Math.floor(between(1, 8) * MIN) : null;
    lives.push({ n, from: t, ends, who: rnd() < 0.7 ? 'main' : 'companion', again });
    t = (again ?? ends) + 3 * MIN;
  }
  // Nothing goes wrong in the last hour, so that whatever was held up has gone out by the end.
  const windows = (count: number, longest: number) => Array.from({ length: count }, () => { const a = between(on, end - 2 * HOUR); return [a, Math.min(a + between(0, longest), end - HOUR)] as const; });
  const unreachable = windows(4, 5 * HOUR), ledgerDown = windows(3, 2 * HOUR), rough = windows(6, 3 * HOUR), double = windows(3, 3 * HOUR);
  const within = (xs: readonly (readonly [number, number])[], t: number) => xs.some(([a, b]) => t >= a && t < b);

  /** When a life is over as the valley sees it at `t`, which for a while after a crash it is not. */
  const over = (l: Life, t: number) => (t < l.ends ? null : l.again === null ? l.ends : t < l.ends + 40_000 ? l.ends : t < l.again ? null : l.again);
  const answer = (q: URLSearchParams, t: number): OwnerPulse | null => {
    if (within(unreachable, t)) return null;
    const now = lives.filter((l) => l.from <= t).at(-1)!, from = q.has('from') ? Number(q.get('from')) : now.n - 11;
    const deaths = lives.filter((l) => l.from <= t && l.n >= from).flatMap((l) => { const at = over(l, t); return at === null ? [] : [death({ id: `g${l.n}-401:${l.who}`, life: l.n, who: l.who, at })]; }).reverse();
    return pulseOf({ life: life(now.n), minute: (t - now.from) / 10_000, deaths, discovery: q.has('since') ? PULSE.discovery : null });
  };

  let clock = on;
  const w = world((q) => answer(q, clock));
  /** One process: each thing it does may be the last it does, before or after it took effect. */
  const process = (t: number): Deps => {
    let dead = false;
    const at = async <T>(work: () => Promise<T>): Promise<T> => {
      for (let i = Math.floor(rnd() * 4); i > 0; i--) await Promise.resolve();
      const p = within(rough, t) ? rnd() : 1;
      if (dead || p < 0.12) { dead = true; throw new Error('killed before'); }
      const out = await work();
      if (p < 0.24) { dead = true; throw new Error('killed after'); }
      return out;
    };
    return {
      read: (now) => at(() => w.deps.read(now)),
      write: (m) => at(() => w.deps.write(m)),
      pulse: (q) => at(() => w.deps.pulse(q)),
      tell: (...a) => at(async () => (within(ledgerDown, t) ? null : w.deps.tell(...a))),
    };
  };
  for (; clock < end; clock += MIN + Math.floor(rnd() * 900)) {
    const now = new Date(clock);
    await Promise.all(Array.from({ length: within(double, clock) ? 2 : 1 }, () => check(now, process(clock))));
  }
  const since = Date.parse(w.memory()!.since);
  const key = (l: Life) => `death:g${l.n}-401:${l.who}`, rows = w.told().map((r) => r.key);
  return {
    // One that ended before it was switched on and happened again after may be told or not: it is both old and new.
    must: lives.filter((l) => l.ends > since && (l.again ?? l.ends) < clock - 2 * MIN).map(key),
    mustNot: lives.filter((l) => (l.again ?? l.ends) <= since).map(key),
    deaths: rows.filter((k) => k.startsWith('death:')),
    days: rows.filter((k) => k.startsWith('discovery:')),
  };
}

describe('through crashes, outages and two processes at once', () => {
  it('every death since it was switched on is told once, and none from before', async () => {
    // WILDMIND_ORDEALS=3000 for the long run.
    const runs = Number(process.env.WILDMIND_ORDEALS) || 40;
    let deaths = 0;
    for (let seed = 1; seed <= runs; seed++) {
      const r = await ordeal(seed);
      expect(r.must.filter((k) => !r.deaths.includes(k)), `seed ${seed}: never told`).toEqual([]);
      expect(r.deaths.filter((k) => r.mustNot.includes(k)), `seed ${seed}: told of old news`).toEqual([]);
      // A second telling would have a key of its own, with a number after the id.
      expect(r.deaths.filter((k) => !/^death:g\d+-401:(main|companion)$/.test(k)), `seed ${seed}: told twice`).toEqual([]);
      expect(new Set(r.days).size, `seed ${seed}: two discoveries in a day`).toBe(r.days.length);
      deaths += r.deaths.length;
    }
    expect(deaths).toBeGreaterThan(runs * 4);
  }, 600_000);
});
