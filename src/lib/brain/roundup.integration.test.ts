/**
 * Sunday's message and the view's two lines against Postgres.
 *
 * Excluded from the ordinary merge gate with the other integration tests. Run:
 *   npx vitest run src/lib/brain/roundup.integration.test.ts
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

const h = vi.hoisted(() => ({ aims: [] as unknown[], sent: [] as Array<{ title: string; body: string; url: string }>, fails: false }));
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: vi.fn(async (m: { title: string; body: string; url: string }) => { h.sent.push(m); return h.fails ? { raised: false, reason: 'error' } : { raised: true }; }) }));
vi.mock('./ambitions.server', () => ({ activeNow: vi.fn(async () => h.aims) }));

import { db } from '$lib/db';
import { appSettings, daydreamThoughts, jkaiAct } from '$lib/db/schema';
import { LOOPS_KEY, sendWeeklyDigest } from '$lib/daydream/act/loops.server';
import { NO_STEP_REASON } from '$lib/daydream/act/loops';
import { ROUNDUP_KEY, ROUNDUP_REASON } from './roundup';
import { doneLine, loadRoundUp, SEEN_KEY, stampSeen } from './roundup.server';

// Sundays far enough ahead that nothing else in a shared database falls in their week.
const SUNDAY = new Date('2033-03-06T19:00:00Z');
const EARLIER = new Date('2032-03-07T19:00:00Z');
const IDS = ['itest-roundup-1', 'itest-roundup-2'];
const KEYS = [LOOPS_KEY, ROUNDUP_KEY, SEEN_KEY];
const PURPOSE = 'roundup-itest';
let before: Array<{ key: string; value: unknown }> = [];

const thought = (id: string, at: Date, reason: string, ambitionId: string | null) => ({ id, kind: 'think_suggest', title: `Invented ${id}`, explanation: 'x', dedupeKey: id, status: 'suppressed', suppressedReason: reason, ambitionId, createdAt: at });

beforeAll(async () => {
  before = await db.select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, KEYS));
  await db.delete(appSettings).where(inArray(appSettings.key, KEYS));
  await db.delete(daydreamThoughts).where(inArray(daydreamThoughts.id, IDS));
});
afterAll(async () => {
  await db.delete(daydreamThoughts).where(inArray(daydreamThoughts.id, IDS));
  await db.delete(jkaiAct).where(eq(jkaiAct.purpose, PURPOSE));
  await db.delete(appSettings).where(inArray(appSettings.key, KEYS));
  if (before.length) await db.insert(appSettings).values(before);
});

describe('Sunday', () => {
  it('sends the digest it always did when no ambition is on', async () => {
    h.aims = [];
    await db.insert(daydreamThoughts).values(thought(IDS[0], new Date('2032-03-05T12:00:00Z'), NO_STEP_REASON, null));
    expect(await sendWeeklyDigest(EARLIER)).toBe(true);
    expect(h.sent.at(-1)).toMatchObject({ title: 'This week: 1 thing noticed, nothing to do', url: '/jkai/daydreams' });
    expect(await loadRoundUp()).toBeNull();
  });

  it('sends the round-up in its place when one is, and keeps the detail for the feed', async () => {
    h.aims = [{ id: 'itest-aim', words: 'Play a whole piece on the piano without stopping', state: 'active', under: { asks: [{ id: 'q', text: 'Which piece?', state: 'him', at: '' }] } }];
    await db.insert(daydreamThoughts).values(thought(IDS[1], new Date('2033-03-04T12:00:00Z'), ROUNDUP_REASON, 'itest-aim'));
    // The first push does not go. The one sent an hour later still has the week in it.
    h.fails = true;
    expect(await sendWeeklyDigest(SUNDAY)).toBe(false);
    h.fails = false;
    expect(await sendWeeklyDigest(new Date(SUNDAY.getTime() + 3_600_000))).toBe(true);
    expect(h.sent.at(-1)).toMatchObject({ title: 'Your week with jkai is ready', body: '1 thing needs you. 1 ambition on.', url: '/jkai/daydreams?roundup=1' });
    expect((await loadRoundUp())!.ambitions[0]).toMatchObject({ id: 'itest-aim', notes: [{ id: IDS[1] }] });
    // Once a week.
    expect(await sendWeeklyDigest(SUNDAY)).toBe(false);
  });
});

describe('since you last looked', () => {
  const first = new Date('2034-01-01T09:00:00Z');
  const plus = (mins: number) => new Date(first.getTime() + mins * 60_000);
  const done = async () => (await doneLine(plus(60), first))?.text ?? null;

  it('counts from the visit before this one, and a visit is ten minutes long', async () => {
    await db.delete(appSettings).where(eq(appSettings.key, SEEN_KEY));
    await stampSeen(first);
    expect(await done()).toBeNull();
    await db.insert(jkaiAct).values([
      { tool: 'needs_me_update', effect: 'mutate', via: 'test', purpose: PURPOSE, state: 'done', at: plus(5), args: { op: 'add', text: 'Buy strings' } },
      // Its own housekeeping is not a thing done for him.
      { tool: 'plan_offer', effect: 'mutate', via: 'test', purpose: PURPOSE, state: 'done', at: plus(6) },
    ]);
    await stampSeen(plus(30));
    expect(await done()).toBe('1 thing for you');
    // Still the same visit: nothing moves.
    await stampSeen(plus(35));
    expect(await done()).toBe('1 thing for you');
    await stampSeen(plus(50));
    expect(await done()).toBeNull();
  });
});
