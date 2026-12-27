import { describe, expect, it } from 'vitest';
import * as g from './daft-derby';
import { FINISH, Turn, replay, type Race, type Runner } from './daft-derby-race';
import { RACER_IDS, type RacerId } from './daft-derby-racers';

const T0 = 1_790_000_000_000;

function chance(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function room(n: number, options: Record<string, unknown> = {}): g.Room {
  const people = Array.from({ length: n }, (_, i) => ({ id: `p_${i}`, name: `P${i}` }));
  const r = g.createRoom({ id: 'g', host: people[0], invite: people.slice(1), difficulty: 'medium', options, now: T0 });
  for (const p of people.slice(1)) g.join(r, p.id, T0);
  g.start(r, 'p_0', T0);
  return r;
}

/** Plays a whole game, everybody pressing something they are allowed to. */
function playOut(r: g.Room, rng: () => number, each: (r: g.Room, now: number) => void = () => {}) {
  let now = T0;
  for (let i = 0; i < 5000 && r.phase !== 'finished'; i++) {
    for (const p of r.players) {
      const w = g.toWire(r, p.id, now);
      if (p.status === 'joined' && r.phase === 'draft' && w.draft?.pickerId === p.id && rng() < 0.8) {
        const left = w.draft.market.filter((x) => !w.draft!.taken[x]);
        g.pick(r, p.id, { racer: left[Math.floor(rng() * left.length)] }, now);
      } else if (r.phase === 'lineup' && p.status === 'joined' && !p.sent && rng() < 0.8) {
        g.send(r, p.id, { racer: p.team[Math.floor(rng() * p.team.length)] }, now);
      } else if (r.phase === 'race' && w.mine.options.length && rng() < 0.8) {
        const key = w.mine.options[Math.floor(rng() * w.mine.options.length)];
        g.act(r, p.id, { seq: r.turn!.seq, key, target: w.mine.targets[0] }, now, rng);
      }
    }
    each(r, now);
    now = Math.max(now + 1, g.deadline(r) ?? now);
    g.advance(r, now, rng);
  }
  return now;
}

const run = (racer: RacerId, pos: number, more: Partial<Runner> = {}): Runner => ({ racer, playerId: `p_${racer}`, pos, down: false, out: false, place: null, ...more });
const race = (...runners: Runner[]): Race => ({ track: 'lane', runners, at: 0, turns: 0 });
function turn(rc: Race) {
  const points: Record<string, number> = {};
  return { t: new Turn(rc, (id, n) => (points[id] = (points[id] ?? 0) + n)), points };
}
const at = (rc: Race, id: RacerId) => rc.runners.find((r) => r.racer === id)!;

describe('a whole game', () => {
  it('finishes for every size of table, and what the TV plays back is what happened', () => {
    const wins: Record<string, [number, number]> = {};
    let minutes = 0;
    let games = 0;
    for (let n = 1; n <= 8; n++) {
      for (let seed = 0; seed < (process.env.SHOW ? 25 : 5); seed++) {
        const r = room(n);
        const rng = chance(seed * 31 + n);
        let last = 0;
        const end = playOut(r, rng, (x) => {
          if (x.phase === 'race' && x.turn!.list.length && x.turn!.seq !== last) {
            last = x.turn!.seq;
            const { shown, over } = replay(x.turn!.before, x.turn!.list, Infinity);
            expect(over).toBe(true);
            for (const s of x.race!.runners) expect(shown.get(s.racer), s.racer).toEqual({ pos: s.pos, down: s.down, out: s.out, place: s.place });
          }
          if (x.phase === 'result' && x.phaseEndsAt! - g.RESULT_MS >= 0) {
            for (const s of x.race!.runners) {
              const w = (wins[s.racer] ??= [0, 0]);
              w[1]++;
              if (s.place === 1) w[0]++;
              expect(s.pos).toBeGreaterThanOrEqual(0);
              expect(s.pos).toBeLessThanOrEqual(FINISH);
            }
          }
        });
        expect(r.phase).toBe('finished');
        expect(r.raceNumber).toBe(r.races);
        expect(r.races).toBe(n === 8 ? 3 : 4);
        minutes += (end - T0) / 60_000;
        games++;
      }
    }
    expect(Object.keys(wins).length).toBeGreaterThan(RACER_IDS.length - 3);
    if (process.env.SHOW) {
      console.log('minutes a game', (minutes / games).toFixed(1));
      console.log(Object.entries(wins).map(([k, [w, m]]) => [k, Math.round((100 * w) / m), m] as const).sort((a, b) => b[1] - a[1]).map((x) => x.join(' ')).join('\n'));
    }
  });

  it('carries on when people leave, and closes when they all have', () => {
    const r = room(4);
    const rng = chance(4);
    g.advance(r, T0 + g.COUNTDOWN_MS, rng);
    g.leave(r, g.picker(r)!, T0 + g.COUNTDOWN_MS + 1);
    expect(g.deadline(r)! - T0).toBeLessThan(g.COUNTDOWN_MS + 2_000);
    playOut(r, rng);
    expect(r.phase).toBe('finished');
    for (const p of r.players) g.leave(r, p.id, T0);
    expect(r.phase).toBe('closed');
  });
});

describe('secrets', () => {
  it('says who is ready for the line but not who they sent', () => {
    const r = room(2);
    const rng = chance(9);
    while (r.phase !== 'lineup') g.advance(r, g.deadline(r)!, rng);
    const racer = r.players[0].team[1];
    g.send(r, 'p_0', { racer }, T0);
    const other = g.toWire(r, 'p_1', T0);
    expect(other.players[0].ready).toBe(true);
    expect(JSON.stringify({ ...other, players: other.players.map((p) => ({ ...p, team: [] })) })).not.toContain(racer);
    expect(g.toWire(r, 'p_0', T0).mine.sent).toBe(racer);
  });

  it('takes only your own turn, once', () => {
    const r = room(3);
    const rng = chance(2);
    while (r.phase !== 'race' || r.turn!.stage !== 'ready' || !g.ownerOf(r, r.turn!.who)) g.advance(r, g.deadline(r)!, rng);
    const me = g.ownerOf(r, r.turn!.who)!;
    const other = r.players.find((p) => p.id !== me)!.id;
    const seq = r.turn!.seq;
    expect(() => g.act(r, other, { seq, key: 'roll', target: null }, T0, rng)).toThrow(/not your turn/);
    expect(() => g.act(r, me, { seq, key: 'fly', target: null }, T0, rng)).toThrow(/cannot/);
    g.act(r, me, { seq, key: 'roll', target: null }, T0, rng);
    expect(() => g.act(r, me, { seq, key: 'roll', target: null }, T0, rng)).toThrow(/gone/);
  });
});

describe('the powers', () => {
  it('trips whoever passes Banana Skin, and kicks whoever Kev passes', () => {
    const rc = race(run('kev', 2), run('skin', 4), run('edna', 5));
    turn(rc).t.move(at(rc, 'kev'), 6);
    expect(at(rc, 'kev')).toMatchObject({ pos: 8, down: true });
    expect(at(rc, 'skin').pos).toBe(2);
    expect(at(rc, 'edna').pos).toBe(3);
  });

  it('swallows one, but not two', () => {
    const one = race(run('gob', 2), run('edna', 5), run('sid', 9));
    turn(one).t.move(at(one, 'gob'), 3);
    expect(at(one, 'edna').out).toBe(true);
    const two = race(run('gob', 2), run('edna', 5), run('sid', 5));
    turn(two).t.move(at(two, 'gob'), 3);
    expect(two.runners.some((r) => r.out)).toBe(false);
  });

  it('bumps anybody off Baby Bulk, and lets Lionel hop', () => {
    const rc = race(run('edna', 1), run('bulk', 6), run('lionel', 4));
    turn(rc).t.move(at(rc, 'edna'), 5);
    expect(at(rc, 'edna').pos).toBe(5);
    turn(rc).t.move(at(rc, 'lionel'), 1);
    expect(at(rc, 'lionel').pos).toBe(7);
  });

  it('holds Ruth’s line: the exact number or nothing', () => {
    const rc = race(run('edna', 28), run('ruth', 3), run('sid', 1));
    turn(rc).t.move(at(rc, 'edna'), 3);
    expect(at(rc, 'edna')).toMatchObject({ pos: 28, place: null });
    turn(rc).t.move(at(rc, 'edna'), 2);
    expect(at(rc, 'edna').place).toBe(1);
  });

  it('lets the worm have a 1 and Jeeves a 6', () => {
    const rc = race(run('edna', 3), run('worm', 0), run('jeeves', 0));
    expect(turn(rc).t.heard(at(rc, 'edna'), 1)).toBe(true);
    expect(at(rc, 'worm').pos).toBe(1);
    expect(turn(rc).t.heard(at(rc, 'edna'), 6)).toBe(false);
    expect(at(rc, 'jeeves').pos).toBe(2);
  });

  it('adds up what a roll is worth', () => {
    const rc = race(run('nearly', 0), run('treacle', 4), run('brian', 0), run('lil', 9));
    expect(turn(rc).t.worth(at(rc, 'nearly'), 3)).toBe(3 + 2 + 1 - 1);
    expect(turn(rc).t.worth(at(rc, 'lil'), 3)).toBe(2);
  });

  it('takes Clive along, and noses Neville forward', () => {
    const rc = race(run('edna', 3), run('clive', 3), run('neville', 0));
    turn(rc).t.main(at(rc, 'edna'), 4);
    expect(at(rc, 'clive').pos).toBe(7);
    expect(at(rc, 'neville').pos).toBe(1);
  });

  it('gives the last one standing the place left over', () => {
    const rc = race(run('gob', 2), run('edna', 5));
    turn(rc).t.move(at(rc, 'gob'), 3);
    turn(rc).t.move(at(rc, 'gob'), 25);
    expect(at(rc, 'gob').place).toBe(1);
  });

  it('never goes round for ever', () => {
    const rc = race(run('elbows', 10), run('simon', 9), run('neville', 9), run('kev', 8), run('skin', 9), run('hector', 7));
    const { t } = turn(rc);
    for (const r of rc.runners) t.move(r, 1);
    expect(t.list.length).toBeLessThan(120);
  });
});
