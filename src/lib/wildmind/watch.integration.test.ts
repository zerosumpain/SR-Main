import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { PushMessage } from '$lib/server/apns';
import { pulse as reply } from './replies.fixture';

// The Wildmind watcher, the owner's ledger and the push dispatcher together,
// over a real Postgres and a valley that is only a `fetch`. What this proves
// that watch.test.ts cannot: the ledger's primary key is what stops a second
// alert when two processes find the same death at the same moment.

const h = vi.hoisted(() => ({ env: {} as Record<string, string | undefined> }));
vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('$lib/events/platform-bus', () => ({ emit: vi.fn() }));
Object.assign(h.env, { DATABASE_URL: process.env.DATABASE_URL, WILDMIND_OWNER_URL: 'http://wildmind.test:5393', WILDMIND_OWNER_TOKEN: 'k'.repeat(40) });

const database = process.env.DATABASE_URL ?? '';
const enabled = /(?:127\.0\.0\.1|localhost):15445\//.test(database)
  || (process.env.GITHUB_ACTIONS === 'true' && /(?:127\.0\.0\.1|localhost):5432\/strange_rambling$/.test(database));

const MIN = 60_000, HOUR = 60 * MIN;
const NOON = Date.parse('2026-12-22T12:00:00Z');
const at = (ms: number) => new Date(NOON + ms);
const LIFE = { id: 'g28-401', n: 28, days: 4306, state: 'alive', stopped: false, bornAt: 1, record: true, best: { life: 2, days: 2356.3 } };
const DEATH = { id: 'g28-401:companion', life: 28, who: 'companion', name: 'Wren', how: 'died', day: 4310, days: 4310.4, cause: 'cold', words: 'the cold', at: NOON + HOUR, record: true, best: LIFE.best, after: null };

/** What the valley answers; null for a valley that does not. */
let valley: Record<string, unknown> | null = null;

/** The watcher as another process has it: modules, timers and database connections of its own. */
async function start() {
  vi.resetModules();
  const [watch, dispatch, store, schema] = await Promise.all([import('./watch.server'), import('$lib/server/notify/push-dispatch'), import('$lib/db'), import('$lib/db/schema')]);
  return { ...watch, ...dispatch, db: store.db, ...schema };
}
type Process = Awaited<ReturnType<typeof start>>;

describe.skipIf(!enabled)('the Wildmind watcher over the real ledger', () => {
  let one: Process, two: Process;
  const rows = () => one.db.select().from(one.notificationEvents).where(eq(one.notificationEvents.category, 'wildmind'));
  const memory = async () => (await one.db.select().from(one.notificationWatermarks).where(eq(one.notificationWatermarks.id, 'wildmind')))[0]?.snapshot as { since: string; life: number | null; deaths: { id: string }[] } | undefined;
  const clean = async () => {
    await one.db.delete(one.notificationEvents).where(eq(one.notificationEvents.category, 'wildmind'));
    await one.db.delete(one.notificationWatermarks).where(eq(one.notificationWatermarks.id, 'wildmind'));
    await one.db.delete(one.notificationRoutes).where(eq(one.notificationRoutes.category, 'wildmind'));
  };
  /** Both processes push what is waiting, at once, to a phone that takes everything. */
  const push = async () => {
    const sent: PushMessage[] = [];
    const to = async (m: PushMessage) => { sent.push(m); return { reached: new Set(['owner@example.test']), sent: 1, failed: 0, muted: 0 }; };
    await Promise.all([one.dispatchPending({ push: to }), two.dispatchPending({ push: to })]);
    return sent.filter((m) => m.userInfo?.category === 'wildmind');
  };

  beforeEach(async () => {
    vi.stubGlobal('fetch', async () => (valley ? Response.json({ ...reply, life: LIFE, deaths: [], discovery: null, ...valley }) : Promise.reject(new TypeError('fetch failed'))));
    for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {});
    one ??= await start();
    two ??= await start();
    await clean();
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  afterAll(async () => { if (one) await clean(); });

  it('one death is one alert, with two processes finding it at once and a crash after', async () => {
    valley = {};
    await Promise.all([one.tick(at(0)), two.tick(at(0))]);
    expect(await rows()).toEqual([]);
    const before = (await memory())!;
    expect(before).toMatchObject({ since: at(0).toISOString(), life: 28 });

    valley = { deaths: [DEATH] };
    const found = await Promise.all([one.tick(at(HOUR + MIN)), two.tick(at(HOUR + MIN))]);
    expect(found.flatMap((r) => r.deaths)).toEqual([DEATH.id]);

    // Killed after telling and before writing it down: what is remembered is from before.
    await one.db.update(one.notificationWatermarks).set({ snapshot: before }).where(eq(one.notificationWatermarks.id, 'wildmind'));
    expect(await Promise.all([one.tick(at(HOUR + 2 * MIN)), two.tick(at(HOUR + 2 * MIN))])).toEqual([{ state: 'read', deaths: [], discovery: null }, { state: 'read', deaths: [], discovery: null }]);

    // A restart, the next life, and the ledger pruned of what is old.
    two = await start();
    valley = { life: { ...LIFE, id: 'g29-401', n: 29, days: 1 }, deaths: [DEATH] };
    await two.tick(at(HOUR + 5 * MIN));
    expect((await memory())!.life).toBe(29);
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ title: 'Wren has died', body: 'Day 4,310, of the cold. The longest life yet. The record before it was 2,356 days.', severity: 'alert', url: 'sr://wildmind/stats', nativeAt: null, whatsappAt: null });

    const sent = await push();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: 'Wren has died', tier: 'minimal', level: 'active', threadId: 'wildmind', userInfo: { url: 'sr://wildmind/stats', kind: 'death' } });
    expect(await push()).toEqual([]);

    await one.db.delete(one.notificationEvents).where(eq(one.notificationEvents.category, 'wildmind'));
    await Promise.all([one.tick(at(100 * 24 * HOUR)), two.tick(at(100 * 24 * HOUR))]);
    expect(await rows()).toEqual([]);
  });

  it('a death while the valley and then the ledger were out of reach is told when they are back', async () => {
    valley = {};
    await one.tick(at(0));
    valley = null;
    expect((await one.tick(at(MIN))).state).toBe('offline');
    valley = { life: { ...LIFE, id: 'g29-401', n: 29, days: 9 }, deaths: [DEATH] };
    vi.spyOn(one.db, 'insert').mockImplementationOnce(() => { throw new Error('the ledger is out of reach'); });
    expect((await one.tick(at(3 * HOUR))).deaths).toEqual([]);
    expect(await rows()).toEqual([]);
    expect((await memory())!.life).toBe(28);
    expect((await one.tick(at(3 * HOUR + MIN))).deaths).toEqual([DEATH.id]);
    expect(await rows()).toHaveLength(1);
  });

  it('the best of the day goes out once, to every level and without a sound', async () => {
    valley = {};
    await one.tick(at(0));
    valley = { discovery: reply.discovery };
    await Promise.all([one.tick(at(6 * HOUR)), two.tick(at(6 * HOUR))]);
    await Promise.all([one.tick(at(6 * HOUR + 15 * MIN)), two.tick(at(6 * HOUR + 15 * MIN))]);
    expect(await rows()).toHaveLength(1);
    const sent = await push();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: 'New from JKai: Reed fish net', tier: 'minimal', level: 'passive', userInfo: { url: 'sr://wildmind/invention?id=fish_net', kind: 'discovery' } });
    expect(sent[0].sound).toBeUndefined();
  });

  it('with the category turned off on the phone, it is put away once and never pushed later', async () => {
    const { setRoute } = await import('$lib/server/notify');
    await setRoute('wildmind', { native: false });
    valley = {};
    await one.tick(at(0));
    valley = { deaths: [DEATH] };
    await one.tick(at(HOUR + MIN));
    await setRoute('wildmind', { native: true });
    await one.tick(at(HOUR + 2 * MIN));
    expect(await rows()).toHaveLength(1);
    expect(await push()).toEqual([]);
  });

  it('what was written down and cannot be read does not leave it deaf', async () => {
    await one.db.insert(one.notificationWatermarks).values({ id: 'wildmind', fingerprint: 'x', snapshot: { v: 'nonsense' } });
    valley = {};
    await one.tick(at(0));
    valley = { deaths: [DEATH] };
    expect((await one.tick(at(HOUR + MIN))).deaths).toEqual([DEATH.id]);
  });
});
