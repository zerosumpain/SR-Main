import { describe, expect, it } from 'vitest';
import * as g from './biscuit-raid';
import type { Card, Choice, Danger, Room } from './biscuit-raid';

const T0 = 1_800_000_000_000;

/** A small seeded generator, so a failure can be replayed. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p_${i}`);
const food = (crumbs: number, id = `f${crumbs}`): Card => ({ id, kind: 'food', thing: 'oats', crumbs });
const danger = (thing: Danger, i = 1): Card => ({ id: `${thing}-${i}`, kind: 'danger', thing });
const cherry: Card = { id: 'cherry', kind: 'treat', thing: 'cherry', crumbs: 6 };

/** A game under way with `n` mice, its clock, and the first night's deck stacked if given. */
function game(n: number, deck?: Card[], seed = 1) {
  const [host, ...rest] = ids(n).map((id) => ({ id, name: `Mouse ${id.slice(2)}` }));
  const room = g.createRoom({ id: 'g_test', host, invite: rest, difficulty: 'medium', now: T0 });
  for (const p of rest) g.join(room, p.id, T0);
  g.start(room, host.id, T0);
  const rng = seeded(seed);
  const clock = { now: T0 };
  /** Let the running phase time out. */
  const step = () => {
    clock.now = g.deadline(room)!;
    g.advance(room, clock.now, rng);
    return room.phase;
  };
  const to = (phase: g.Phase) => {
    for (let i = 0; room.phase !== phase; i++) {
      if (i > 400) throw new Error(`never reached ${phase} (in ${room.phase})`);
      step();
    }
  };
  const pick = (id: string, choice: Choice) => g.choose(room, id, { night: room.night!.number, step: room.night!.step, choice }, clock.now);
  const everyone = (choices: Record<string, Choice>) => {
    to('choose');
    for (const [id, c] of Object.entries(choices)) pick(id, c);
    to('decide');
  };
  to('night');
  if (deck) room.night!.deck = [...deck];
  return { room, clock, rng, step, to, pick, everyone };
}

const by = (room: Room, id: string) => room.players.find((p) => p.id === id)!;

/** Every crumb turned up tonight is in a jar, in somebody's arms, on the shelf or on the floor. */
function nightBalances(room: Room) {
  const n = room.night!;
  const up = n.turned.reduce((sum, c) => sum + (c.kind === 'danger' ? 0 : c.crumbs), 0);
  const treats = n.treatsOnShelf.reduce((sum, t) => sum + g.TREATS[t].crumbs, 0);
  const held = room.players.reduce((sum, p) => sum + p.haul, 0);
  return up === n.banked + held + n.shelf + treats + n.lost;
}

describe('Biscuit Raid: a night on the shelf', () => {
  it('shares food among everybody out and leaves the remainder on the shelf', () => {
    const { room, to } = game(3, [food(11)]);
    to('reveal');
    expect(room.players.map((p) => p.haul)).toEqual([3, 3, 3]);
    expect(room.night!.shelf).toBe(2);
    expect(room.night!.turned[0]).toMatchObject({ each: 3, among: 3 });
  });

  it('banks a runner’s haul with their share of the leftovers', () => {
    const { room, everyone } = game(3, [food(11), food(9)]);
    everyone({ p_0: 'home', p_1: 'home', p_2: 'on' });
    expect(by(room, 'p_0')).toMatchObject({ score: 4, haul: 0, out: false, bestNight: 4 });
    expect(by(room, 'p_1').score).toBe(4);
    expect(by(room, 'p_2')).toMatchObject({ score: 0, haul: 3, out: true });
    expect(room.night!.shelf).toBe(0);
    expect(nightBalances(room)).toBe(true);
  });

  it('gives a treat only to a mouse running home alone', () => {
    const two = game(3, [cherry, food(9), food(9, 'x')]);
    two.everyone({ p_0: 'home', p_1: 'home', p_2: 'on' });
    expect(by(two.room, 'p_0').score).toBe(0);
    expect(two.room.night!.treatsOnShelf).toEqual(['cherry']);
    two.everyone({ p_2: 'home' });
    expect(by(two.room, 'p_2').score).toBe(9 + 6);
    expect(two.room.night!.treatsOnShelf).toEqual([]);
    expect(nightBalances(two.room)).toBe(true);
  });

  it('takes a treat that was seen out of the deck, and keeps an unseen one for later nights', () => {
    const seen = game(2, [cherry, danger('cat', 1), danger('cat', 2)]);
    seen.to('bust');
    seen.to('night');
    expect(seen.room.larder.filter((c) => c.kind === 'treat').map((c) => c.thing)).toEqual(['tart']);
    const unseen = game(2, [danger('cat', 1), danger('cat', 2)]);
    unseen.to('bust');
    unseen.to('night');
    expect(unseen.room.larder.filter((c) => c.kind === 'treat').map((c) => c.thing)).toEqual(['cherry', 'tart']);
  });

  it('lets the first of a danger off with a scare and catches everybody out on the second', () => {
    const { room, to, step, everyone } = game(3, [food(12), danger('cat', 1), danger('trap', 1), danger('cat', 2)]);
    everyone({ p_0: 'on', p_1: 'on', p_2: 'on' });
    to('reveal');
    expect(room.night!.bust).toBeNull();
    everyone({ p_0: 'on', p_1: 'on', p_2: 'on' });
    everyone({ p_0: 'home', p_1: 'on' });
    expect(by(room, 'p_0').score).toBe(4);
    step(); // creep
    expect(step()).toBe('bust');
    expect(room.night!.bust).toEqual({
      danger: 'cat',
      lost: [
        { playerId: 'p_1', crumbs: 4 },
        { playerId: 'p_2', crumbs: 4 },
      ],
      escaped: ['p_0'],
    });
    expect(room.players.map((p) => p.haul)).toEqual([0, 0, 0]);
    expect(by(room, 'p_0').score).toBe(4);
    expect(nightBalances(room)).toBe(true);
    // The cat that caught them is out of the game; the trap that only scared them is not.
    to('night');
    expect(g.toScreen(room, T0).dangersLeft).toEqual({ cat: 2, trap: 3, broom: 3, torch: 3, creak: 3 });
  });

  it('ends the night at once when everybody runs home together, and shows what was next', () => {
    const { room, everyone, step } = game(4, [food(18), danger('cat', 1)]);
    everyone({ p_0: 'home', p_1: 'home', p_2: 'home', p_3: 'home' });
    expect(room.players.map((p) => p.score)).toEqual([4, 4, 4, 4]);
    expect(room.night!.shelf).toBe(2);
    expect(g.toScreen(room, T0).night!.next).toBeNull();
    expect(step()).toBe('dawn');
    expect(g.toScreen(room, T0).night!.next).toMatchObject({ thing: 'cat' });
    expect(step()).toBe('night');
    expect(room.night).toMatchObject({ number: 2, treat: 'tart', shelf: 0, turned: [], next: null });
    expect(room.players.every((p) => p.out)).toBe(true);
  });

  it('counts the honest risk from what has been seen', () => {
    const { room, to } = game(2, [danger('cat', 1), danger('cat', 2), food(5), food(3), food(4)]);
    expect(g.riskLabel(g.risk(room.night!))).toBe('Nothing to fear yet');
    to('reveal');
    expect(g.risk(room.night!)).toEqual({ bad: 1, left: 4 });
    expect(g.riskLabel(g.risk(room.night!))).toBe('About 1 in 4 chance of trouble');
    expect(g.riskLabel({ bad: 1, left: 2 })).toBe('About evens on trouble');
    expect(g.riskLabel({ bad: 2, left: 3 })).toBe('Trouble is more likely than not');
  });
});

describe('Biscuit Raid: choosing', () => {
  it('goes to the drum roll as soon as everybody has picked, and still lets a mouse change its mind', () => {
    const { room, to, pick, step, clock } = game(2, [food(8), food(8, 'x')]);
    to('choose');
    pick('p_0', 'on');
    expect(room.phase).toBe('choose');
    pick('p_0', 'home');
    clock.now += 2_000;
    pick('p_1', 'on');
    expect(room.phase).toBe('hush');
    expect(room.phaseEndsAt).toBe(clock.now + g.HUSH_MS);
    pick('p_1', 'home');
    expect(pick('p_1', 'home')).toBe(false); // the same again is not a change
    step();
    expect(room.phase).toBe('decide');
    expect(room.night!.decision!.map((d) => d.choice)).toEqual(['home', 'home']);
    expect(() => pick('p_1', 'on')).toThrow(/Too late/);
  });

  it('takes silence as creeping on', () => {
    const { room, to } = game(2, [food(8), food(8, 'x')]);
    to('decide');
    expect(room.night!.decision!.every((d) => d.choice === 'on')).toBe(true);
  });

  it('refuses a stale choice, a nonsense one, a stranger’s and one from a mouse already home', () => {
    const { room, to, everyone, clock } = game(3, [food(9), food(9, 'x')]);
    to('choose');
    const step = room.night!.step;
    expect(() => g.choose(room, 'p_0', { night: 1, step: step - 1, choice: 'on' }, clock.now)).toThrow(/Too late/);
    expect(() => g.choose(room, 'p_0', { night: 1, step, choice: 'fly' }, clock.now)).toThrow(/Creep on or run home/);
    expect(() => g.choose(room, 'p_nobody', { night: 1, step, choice: 'on' }, clock.now)).toThrow(/not in this game/);
    everyone({ p_0: 'home', p_1: 'on', p_2: 'on' });
    to('choose');
    expect(() => g.choose(room, 'p_0', { night: 1, step: room.night!.step, choice: 'on' }, clock.now)).toThrow(/already home/);
  });
});

describe('Biscuit Raid: secrets', () => {
  const wires = (room: Room, me: string) => JSON.stringify([g.toWire(room, me, T0), g.toScreen(room, T0)]);

  it('sends the same bytes whatever another player has secretly chosen', () => {
    const play = (theirs: Choice) => {
      const { room, to, pick } = game(3, [food(9), food(9, 'x')]);
      to('choose');
      pick('p_1', theirs);
      const choosing = wires(room, 'p_0');
      pick('p_0', 'on');
      pick('p_2', 'on');
      expect(room.phase).toBe('hush');
      return [choosing, wires(room, 'p_0')];
    };
    expect(play('home')).toEqual(play('on'));
  });

  it('says who has decided, and tells a player only their own choice', () => {
    const { room, to, pick } = game(3, [food(9), food(9, 'x')]);
    to('choose');
    pick('p_1', 'home');
    expect(g.toScreen(room, T0).night!.decidedIds).toEqual(['p_1']);
    expect(g.toWire(room, 'p_1', T0).mine).toBe('home');
    expect(g.toWire(room, 'p_0', T0).mine).toBeNull();
    expect(g.toScreen(room, T0)).not.toHaveProperty('mine');
  });

  it('sends the same bytes whatever order the deck is in, in every phase of a night', () => {
    const up = [danger('cat', 1), food(9)];
    const tail = [food(5), danger('cat', 2), danger('trap', 1), cherry];
    const run = (rest: Card[]) => {
      const { room, step } = game(3, [...up, ...rest]);
      const seen: string[] = [wires(room, 'p_0')];
      // As far as the bowl rattling for the third time: what is under it is still secret.
      for (let guard = 0; !(room.phase === 'creep' && room.night!.turned.length === 2) && guard < 40; guard++) {
        step();
        seen.push(wires(room, 'p_0'));
      }
      expect(room.night!.turned).toHaveLength(2);
      return seen;
    };
    expect(run(tail)).toEqual(run([...tail].reverse()));
  });
});

describe('Biscuit Raid: coming and going', () => {
  it('puts a leaver’s haul back on the shelf and carries on', () => {
    const { room, to, clock } = game(3, [food(12), food(9)]);
    to('choose');
    g.leave(room, 'p_0', clock.now);
    expect(room.night!.shelf).toBe(4);
    expect(room.hostId).toBe('p_1');
    expect(nightBalances(room)).toBe(true);
    to('decide');
    expect(room.night!.decision!.map((d) => d.playerId)).toEqual(['p_1', 'p_2']);
  });

  it('stops waiting when the only undecided mouse leaves', () => {
    const { room, to, pick, clock } = game(2, [food(8), food(8, 'x')]);
    to('choose');
    pick('p_0', 'on');
    g.leave(room, 'p_1', clock.now);
    expect(room.phase).toBe('hush');
  });

  it('ends the night when the last mouse out leaves and the rest are home', () => {
    const { room, everyone, to, clock } = game(2, [food(8), food(8, 'x'), food(5)]);
    everyone({ p_0: 'home', p_1: 'on' });
    to('choose');
    g.leave(room, 'p_1', clock.now);
    expect(room.phase).toBe('dawn');
    expect(nightBalances(room)).toBe(true);
    to('finished');
    expect(g.standings(room).map((s) => s.id)).toEqual(['p_0']);
  });

  it('closes when everybody leaves', () => {
    const { room, to, clock } = game(2);
    to('choose');
    g.leave(room, 'p_0', clock.now);
    g.leave(room, 'p_1', clock.now);
    expect(room.phase).toBe('closed');
    expect(g.deadline(room)).toBeNull();
    expect(g.advance(room, clock.now + 1e9, seeded(1))).toBe(false);
  });

  it('starts again from nothing', () => {
    const { room, to, clock } = game(2);
    expect(() => g.again(room, 'p_0', clock.now)).toThrow(/still going/);
    to('finished');
    expect(() => g.again(room, 'p_1', clock.now)).toThrow(/Only the host/);
    g.again(room, 'p_0', clock.now);
    expect(room).toMatchObject({ phase: 'lobby', night: null, phaseEndsAt: clock.now + g.LOBBY_MS });
    expect(room.larder).toEqual(g.stock());
    expect(room.players.every((p) => p.score === 0 && p.haul === 0 && !p.out && p.caught === 0)).toBe(true);
    g.start(room, 'p_0', clock.now);
    to('choose');
  });

  it('holds the lobby for a quarter of an hour, and a room of eight at most', () => {
    const room = g.createRoom({ id: 'g', host: { id: 'p_0', name: 'A' }, invite: [], difficulty: 'easy', now: T0 });
    g.advance(room, T0 + 15 * 60_000 - 1, seeded(1));
    expect(room.phase).toBe('lobby');
    g.advance(room, T0 + 15 * 60_000, seeded(1));
    expect(room.phase).toBe('closed');
    const invite = ids(9).slice(1).map((id) => ({ id, name: id }));
    expect(() => g.createRoom({ id: 'g', host: { id: 'p_0', name: 'A' }, invite, difficulty: 'easy', now: T0 })).toThrow(/Up to 8/);
  });

  it('shares a tie, and nobody wins on nothing', () => {
    const row = (id: string, score: number) => ({ id, name: id, score, bestNight: 0, caught: 0 });
    expect(g.winners([row('a', 9), row('b', 9), row('c', 2)])).toEqual(['a', 'b']);
    expect(g.winners([row('a', 0), row('b', 0)])).toEqual([]);
  });
});

describe('Biscuit Raid: whole games', () => {
  it('plays 400 random games through, every crumb accounted for in every phase', () => {
    let busts = 0;
    let dawns = 0;
    let longest = 0;
    let totalMs = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const rng = seeded(seed);
      const n = 1 + (seed % 8);
      const { room, step, clock } = game(n, undefined, seed * 7919);
      const nerve = ids(n).map(() => 0.05 + rng() * 0.45);
      const jars = new Map<string, number>();
      const nights: string[] = [];
      let last = '';
      for (let guard = 0; room.phase !== 'finished' && room.phase !== 'closed'; guard++) {
        if (guard > 2_000) throw new Error(`seed ${seed} never finished`);
        if (rng() < 0.002) g.leave(room, ids(n)[Math.floor(rng() * n)], clock.now);
        if (room.phase === 'choose') {
          for (const [i, id] of ids(n).entries()) {
            const p = by(room, id);
            // One in ten says nothing; the rest take up to four seconds, all told.
            if (room.phase !== 'choose' || p.status !== 'joined' || !p.out || rng() < 0.1) continue;
            clock.now += rng() * 500;
            g.choose(room, id, { night: room.night!.number, step: room.night!.step, choice: rng() < nerve[i] ? 'home' : 'on' }, clock.now);
          }
        }
        if (room.night) {
          // Plain checks, not matchers: this runs a hundred thousand times.
          const wrong = (what: string) => new Error(`seed ${seed}, night ${room.night!.number}, ${room.phase}: ${what}`);
          if (!nightBalances(room) || room.night.shelf < 0) throw wrong('crumbs do not add up');
          for (const p of room.players) {
            if (!Number.isInteger(p.score) || !Number.isInteger(p.haul) || p.haul < 0) throw wrong(`${p.id} holds ${p.haul}, ${p.score}`);
            if (p.score < (jars.get(p.id) ?? 0)) throw wrong('a jar emptied');
            jars.set(p.id, p.score);
          }
          const wire = JSON.stringify(g.toScreen(room, clock.now));
          if (wire.includes('"deck"') || wire.includes('"choices"')) throw wrong('a secret on the wire');
        }
        const phase = room.phase as g.Phase;
        const key = `${room.night?.number}${phase}`;
        if ((phase === 'bust' || phase === 'dawn') && key !== last) {
          nights.push(phase);
          if (phase === 'bust') busts++;
          else dawns++;
        }
        last = key;
        if ((room.phase as g.Phase) !== 'closed') step();
      }
      if (room.phase === 'finished') {
        expect(nights).toHaveLength(g.NIGHTS);
        // Only dangers that caught somebody have left the game.
        const gone = g.DANGER_IDS.length * g.DANGER_COPIES - room.larder.filter((c) => c.kind === 'danger').length;
        expect(gone).toBe(nights.filter((x) => x === 'bust').length);
        totalMs += clock.now - T0;
        longest = Math.max(longest, clock.now - T0);
      }
    }
    // Both endings are common, and an evening's game is an evening's game.
    expect(busts).toBeGreaterThan(200);
    expect(dawns).toBeGreaterThan(200);
    expect(totalMs / 400 / 60_000).toBeGreaterThan(3);
    expect(longest / 60_000).toBeLessThan(20);
  });
});
