// "Jump ahead" (2026-12-31): a solo mayor's county runs a month on, a few
// times between Regional Days. It must be the engine's own months (the same
// town a county that simply waited would have), bounded, and nobody else's.

import { describe, expect, it } from 'vitest';
import { advance, createRoom, join, moves, revive, start, toWire, type Room } from './hometowns';
import { nextRegionalDayAt, stateHash } from './engine/index';
import { SKIPS_PER_DAY, SKIP_TICKS, SOLO_SKIP_MESSAGE, skipsLeft } from './solo';

/** Tuesday 20 October 2026, 12:00 UTC: the Regional Day (18:00 London) is five hours off. */
const T0 = 1_792_497_600_000;
const host = { id: 'p_host', name: 'Host' };
const kid = { id: 'p_kid', name: 'Kid' };

function play(room: Room, action: string, body: Record<string, unknown>, now: number, who = host.id): void {
  moves[action](room, who, { action, ...body }, now);
}

function county(invite: { id: string; name: string }[] = [], weeks = 12): { room: Room; now: number } {
  const room = createRoom({ id: 'g_000000000011', host, invite, difficulty: 'easy', now: T0 });
  for (const i of invite) join(room, i.id, T0);
  start(room, host.id, T0);
  let now = T0 + 1000;
  play(room, 'found', { site: 0, nameParts: ['Bramble', 'ford'], avatar: 'badger', flag: 1, moveId: 'f' }, now);
  for (let k = 0; k < weeks; k++) play(room, 'sprint', { moveId: `s${k}` }, (now += 10_000));
  return { room, now };
}

function refusal(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

const skips = (room: Room) => toWire(room, host.id, room.updatedAt).me?.skips;

describe('jumping ahead', () => {
  it('runs one month, keeps the next tick and the Regional Day where they were, and counts down', () => {
    const { room, now: founded } = county();
    const c = room.county;
    // A town joins the grid at the boundary after its last founding week (§2.3): start from its first tick.
    const now = founded + c.tickMs;
    advance(room, now);
    const before = { tick: c.towns[0].tick, next: toWire(room, host.id, now).clock.nextTickAt, day: nextRegionalDayAt(c) };
    expect(skips(room)).toBe(SKIPS_PER_DAY);
    play(room, 'skip', { moveId: 'k1' }, now);
    expect(c.towns[0].tick - before.tick).toBe(SKIP_TICKS);
    expect(toWire(room, host.id, now).clock.nextTickAt).toBe(before.next);
    expect(nextRegionalDayAt(c)).toBe(before.day);
    expect(skips(room)).toBe(SKIPS_PER_DAY - 1);
    // A repeat of the same move changes nothing.
    play(room, 'skip', { moveId: 'k1' }, now);
    expect(c.towns[0].tick - before.tick).toBe(SKIP_TICKS);
  });

  it('gives the town the months it would have had by waiting', () => {
    const a = county();
    const b = county();
    play(a.room, 'skip', { moveId: 'k1' }, a.now);
    advance(b.room, b.now);
    const wait = b.now + SKIP_TICKS * b.room.county.tickMs;
    advance(b.room, wait);
    expect(b.room.county.towns[0].tick).toBe(a.room.county.towns[0].tick);
    expect(stateHash(a.room.county.towns[0])).toBe(stateHash(b.room.county.towns[0]));
  });

  it('stops at the day’s allowance and refills at the Regional Day', () => {
    const { room, now } = county();
    for (let k = 0; k < SKIPS_PER_DAY; k++) play(room, 'skip', { moveId: `k${k}` }, now);
    expect(refusal(() => play(room, 'skip', { moveId: 'more' }, now))).toMatch(/No more jumps today/);
    const at = nextRegionalDayAt(room.county) + 60_000;
    do advance(room, at);
    while (room.behind);
    expect(skips(room)).toBe(SKIPS_PER_DAY);
    play(room, 'skip', { moveId: 'tomorrow' }, at);
    expect(skips(room)).toBe(SKIPS_PER_DAY - 1);
  });

  it('is refused in a family county, in the founding weeks and while paused', () => {
    const family = county([kid]);
    expect(skips(family.room)).toBeNull();
    expect(refusal(() => play(family.room, 'skip', { moveId: 'k' }, family.now))).toBe(SOLO_SKIP_MESSAGE);
    const early = county([], 3);
    expect(skips(early.room)).toBeNull();
    expect(refusal(() => play(early.room, 'skip', { moveId: 'k' }, early.now))).toMatch(/founding weeks/);
    const solo = county();
    play(solo.room, 'pause', { moveId: 'p', on: true }, solo.now);
    const tick = solo.room.county.towns[0].tick;
    expect(refusal(() => play(solo.room, 'skip', { moveId: 'k' }, solo.now + 1000))).toMatch(/paused/);
    expect(solo.room.county.towns[0].tick).toBe(tick);
  });

  it('reads a room stored before jumps existed', () => {
    const { room } = county();
    const stored = JSON.parse(JSON.stringify(room)) as Record<string, unknown>;
    delete stored.skips;
    const back = revive(stored, 1);
    expect(back.skips).toBeNull();
    expect(skipsLeft(back, host.id)).toBe(SKIPS_PER_DAY);
  });
});
