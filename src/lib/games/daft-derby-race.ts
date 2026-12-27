// Daft Derby — one race, as pure functions: the track, a turn, and every
// racer's power. A turn is worked out whole, as a list of things that happen;
// the TV plays them back one after another (`replay`), so what it shows and
// what the server decided cannot drift apart.

import { RACERS, type RacerId } from './daft-derby-racers';
import type { Rng } from './tap-duel';

export const FINISH = 30;
export const HALFWAY = 15;

export type Space = { kind: 'star' } | { kind: 'trip' } | { kind: 'slide'; by: number };
export type TrackId = 'lane' | 'wild';
/** The plain one, and the one with things on it. The races take turns. */
export const TRACKS: Record<TrackId, { name: string; spaces: Record<number, Space> }> = {
  lane: { name: 'The Back Lane', spaces: {} },
  wild: {
    name: 'The Allotments',
    spaces: {
      3: { kind: 'star' },
      6: { kind: 'slide', by: 3 },
      10: { kind: 'trip' },
      13: { kind: 'star' },
      16: { kind: 'slide', by: -4 },
      19: { kind: 'slide', by: 2 },
      22: { kind: 'star' },
      24: { kind: 'trip' },
      27: { kind: 'slide', by: -2 },
    },
  },
};

export interface Runner {
  racer: RacerId;
  /** Who it runs for; null for a stray, which makes up the numbers. */
  playerId: string | null;
  pos: number;
  down: boolean;
  out: boolean;
  /** 1 first, 2 second; null while running. */
  place: number | null;
}

export type Happening =
  | { t: 'roll'; who: RacerId; n: number }
  | { t: 'move'; who: RacerId; from: number; to: number }
  | { t: 'warp'; who: RacerId; from: number; to: number }
  | { t: 'down' | 'up' | 'stay' | 'out' | 'power'; who: RacerId }
  | { t: 'point'; who: RacerId; n: number }
  | { t: 'finish'; who: RacerId; place: number };

/** How long the TV spends on each. */
export function happeningMs(h: Happening): number {
  switch (h.t) {
    case 'roll':
      return 1_200;
    case 'move':
      return 250 + Math.min(1_400, Math.abs(h.to - h.from) * 190);
    case 'warp':
      return 800;
    case 'power':
      return 900;
    case 'finish':
      return 1_500;
    case 'out':
      return 1_200;
    default:
      return 750;
  }
}
export const showMs = (list: readonly Happening[]) => list.reduce((n, h) => n + happeningMs(h), 0);

/** The dice and the choices a turn can be made of. */
export type Choice =
  | { key: 'roll' }
  | { key: 'walk' }
  | { key: 'tunnel' }
  | { key: 'swap'; target: RacerId }
  | { key: 'pull'; target: RacerId };

export interface Race {
  track: TrackId;
  /** In turn order. */
  runners: Runner[];
  /** Whose turn: an index of `runners`. */
  at: number;
  turns: number;
}

const active = (r: Runner) => !r.out && r.place === null;
export const running = (race: Race) => race.runners.filter(active);
export const get = (race: Race, id: RacerId) => race.runners.find((r) => r.racer === id)!;

function leaders(race: Race): Runner[] {
  const on = running(race);
  const top = Math.max(...on.map((r) => r.pos));
  return on.filter((r) => r.pos === top);
}
function lasts(race: Race): Runner[] {
  const on = running(race);
  const low = Math.min(...on.map((r) => r.pos));
  return on.filter((r) => r.pos === low);
}

export const isOver = (race: Race) => {
  const placed = race.runners.filter((r) => r.place !== null).length;
  return placed >= 2 || running(race).length === 0 || (placed >= 1 && race.runners.length === 1);
};

/** Powers can set each other off for ever. Past this many in a turn, nobody else reacts. */
const MOST_POWERS = 24;
/** A race this long is called on where everybody stands. */
export const MOST_TURNS = 160;

/** One turn being worked out. */
export class Turn {
  readonly list: Happening[] = [];
  private powers = 0;

  constructor(
    readonly race: Race,
    readonly points: (racer: RacerId, n: number) => void,
  ) {}

  private has(id: RacerId): Runner | null {
    const r = this.race.runners.find((x) => x.racer === id);
    return r && active(r) ? r : null;
  }

  /** A power goes off: said on the TV, and Nosy Neville hears of it. False when there have been too many. */
  power(id: RacerId): boolean {
    if (this.powers >= MOST_POWERS) return false;
    this.powers++;
    this.list.push({ t: 'power', who: id });
    return true;
  }

  /** What follows a power, once it has had its effect. */
  noticed(id: RacerId): void {
    const nosy = id === 'neville' ? null : this.has('neville');
    if (nosy && this.powers < MOST_POWERS) {
      this.powers++;
      this.list.push({ t: 'power', who: 'neville' });
      this.move(nosy, 1);
    }
  }

  award(r: Runner, n: number): void {
    this.list.push({ t: 'point', who: r.racer, n });
    this.points(r.racer, n);
  }

  trip(r: Runner): void {
    if (!active(r) || r.down) return;
    r.down = true;
    this.list.push({ t: 'down', who: r.racer });
  }

  /** Straight to a space: nobody is passed on the way, but it stops there. */
  warp(r: Runner, to: number): void {
    if (!active(r)) return;
    const from = r.pos;
    r.pos = this.settle(r, Math.max(0, to));
    this.list.push({ t: 'warp', who: r.racer, from, to: r.pos });
    this.stopped(r, from);
  }

  /** Where a racer bound for `to` can actually stand: never on Baby Bulk, unless at the start. */
  private settle(r: Runner, to: number): number {
    const bulk = this.has('bulk');
    if (bulk && r !== bulk && to === bulk.pos && to > 0) return to - 1;
    return to;
  }

  private target(r: Runner, by: number): number {
    if (r.racer !== 'lionel' || by <= 0) return Math.max(0, r.pos + by);
    let left = by;
    let at = r.pos;
    while (left > 0 && at < FINISH) {
      at++;
      if (at >= FINISH || !running(this.race).some((x) => x !== r && x.pos === at)) left--;
    }
    return at;
  }

  move(r: Runner, by: number): void {
    if (!active(r) || by === 0 || isOver(this.race)) return;
    const from = r.pos;
    let to = this.target(r, by);
    if (r.racer === 'lionel' && by > 0 && to > from + by) this.power('lionel');
    if (to > FINISH && r.racer !== 'ruth' && this.has('ruth')) {
      if (this.power('ruth')) {
        this.list.push({ t: 'stay', who: r.racer });
        this.noticed('ruth');
        return;
      }
    }
    to = Math.min(FINISH, to);
    const bumped = to < FINISH && this.settle(r, to) !== to;
    if (bumped) to = this.settle(r, to);
    if (to === from) {
      if (bumped && this.power('bulk')) this.noticed('bulk');
      return;
    }
    const others = running(this.race).filter((x) => x !== r);
    const passed = others.filter((x) => (to > from ? x.pos > from && x.pos < to : false));
    r.pos = to;
    this.list.push({ t: 'move', who: r.racer, from, to });
    if (to >= FINISH) this.finish(r);
    if (bumped && this.power('bulk')) this.noticed('bulk');
    // Whoever was gone past. Somebody a power has moved since was still passed.
    for (const x of passed) {
      if (isOver(this.race)) return;
      if (r.racer === 'kev' && active(x) && this.power('kev')) {
        this.move(x, -2);
        this.noticed('kev');
      }
      if (x.racer === 'skin' && active(x) && active(r) && !r.down && this.power('skin')) {
        this.trip(r);
        this.noticed('skin');
      }
    }
    if (active(r) && r.pos === to) this.stopped(r, from);
  }

  /** A racer has come to rest on a space it was not on before. */
  private stopped(r: Runner, from: number): void {
    if (!active(r) || r.pos === from || r.pos === 0) return;
    const at = r.pos;
    const here = () => running(this.race).filter((x) => x !== r && x.pos === at);
    if (r.racer === 'gob' && here().length === 1 && this.power('gob')) {
      const eaten = here()[0];
      eaten.out = true;
      this.list.push({ t: 'out', who: eaten.racer });
      this.noticed('gob');
    }
    if (r.racer === 'elbows') {
      const up = here().filter((x) => !x.down);
      if (up.length && this.power('elbows')) {
        for (const x of up) this.trip(x);
        this.noticed('elbows');
      }
    } else if (!r.down && here().some((x) => x.racer === 'elbows') && this.power('elbows')) {
      this.trip(r);
      this.noticed('elbows');
    }
    if (here().length === 1) {
      const soppy = this.has('simon');
      if (soppy && this.power('simon')) {
        this.move(soppy, 1);
        this.noticed('simon');
      }
    }
    if (active(r) && r.pos === at && !isOver(this.race)) this.space(r, at);
  }

  private space(r: Runner, at: number): void {
    const s = TRACKS[this.race.track].spaces[at];
    if (!s) return;
    if (s.kind === 'star') this.award(r, 1);
    else if (s.kind === 'trip') this.trip(r);
    else if (this.powers < MOST_POWERS) {
      this.powers++;
      this.move(r, s.by);
    }
  }

  private finish(r: Runner): void {
    r.place = this.race.runners.filter((x) => x.place !== null).length + 1;
    this.list.push({ t: 'finish', who: r.racer, place: r.place });
    this.lastOne();
  }

  /** Everybody else gone: the one left takes the next place without running for it. */
  lastOne(): void {
    const left = running(this.race);
    const placed = this.race.runners.filter((x) => x.place !== null).length;
    if (left.length === 1 && placed < 2 && this.race.runners.length > 1) {
      left[0].place = placed + 1;
      this.list.push({ t: 'finish', who: left[0].racer, place: left[0].place });
    }
  }

  // ---- A turn -------------------------------------------------------------

  /** What happens before the roll, whatever is chosen. */
  begin(r: Runner): void {
    const on = running(this.race);
    if (r.racer === 'pam' && this.power('pam')) {
      for (const x of lasts(this.race)) this.move(x, 2);
      this.move(r, 1);
      this.noticed('pam');
    }
    if (r.racer === 'dave' && on.some((x) => x.pos !== r.pos) && this.power('dave')) {
      for (const x of on) if (x !== r && active(x) && x.pos !== r.pos) this.move(x, x.pos < r.pos ? 1 : -1);
      this.noticed('dave');
    }
    if (r.racer === 'drizzle' && on.length > 1 && lasts(this.race).length === 1 && lasts(this.race)[0] === r && this.power('drizzle')) {
      this.award(r, 1);
      this.noticed('drizzle');
    }
    if (r.racer === 'jean') {
      const front = leaders(this.race).filter((x) => x !== r && !x.down);
      if (front.length && this.power('jean')) {
        for (const x of front) this.trip(x);
        this.noticed('jean');
      }
    }
  }

  /** The number a roll is worth to this racer, and any power that changed it. */
  worth(r: Runner, rolled: number): number {
    const on = running(this.race);
    let n = rolled;
    if (r.racer === 'fudge' && rolled <= 2 && this.power('fudge')) {
      n = 4;
      this.noticed('fudge');
    }
    if (r.racer === 'lil' && lasts(this.race).includes(r) && leaders(this.race)[0].pos > r.pos && this.power('lil')) {
      n *= 2;
      this.noticed('lil');
    }
    return n + this.extra(r, on);
  }

  /** Always-on help and hindrance. Quiet: a banner every single turn would be noise. */
  private extra(r: Runner, on: Runner[]): number {
    let n = 0;
    if (r.racer === 'nearly') n += Math.min(3, on.filter((x) => x.pos > r.pos).length);
    if (r.racer === 'swift') n += 2;
    if (r.racer === 'harriet') n += r.pos < HALFWAY ? 3 : -1;
    if (r.racer === 'sid') n -= 1;
    if (r.racer === 'bulk') n += 1;
    if (r.racer === 'dave') n += on.filter((x) => x !== r && x.pos === r.pos).length;
    const brian = this.has('brian');
    if (brian && brian.pos === r.pos) n += 1;
    if (r.racer !== 'treacle' && this.has('treacle')) n -= 1;
    return n;
  }

  /** The main move by a roll: `rolled` is what the die shows, `by` what it is worth. */
  main(r: Runner, by: number): void {
    const riders = running(this.race).filter((x) => x !== r && x.racer === 'clive' && x.pos === r.pos && r.pos > 0);
    const from = r.pos;
    this.move(r, Math.max(0, by));
    const went = r.pos - from;
    for (const x of riders) {
      if (went > 0 && active(x) && x.pos === from && this.power('clive')) {
        this.move(x, went);
        this.noticed('clive');
      }
    }
  }

  /** Others hear the die: the worm on a 1 (true: the mover stays put), Jeeves on a 6. */
  heard(r: Runner, rolled: number): boolean {
    if (rolled === 1 && r.racer !== 'worm') {
      const worm = this.has('worm');
      if (worm && this.power('worm')) {
        this.list.push({ t: 'stay', who: r.racer });
        this.move(worm, 1);
        this.noticed('worm');
        return true;
      }
    }
    if (rolled === 6 && r.racer !== 'jeeves') {
      const jeeves = this.has('jeeves');
      if (jeeves && this.power('jeeves')) {
        this.move(jeeves, 2);
        this.noticed('jeeves');
      }
    }
    return false;
  }

  /** The turn is done: Hector's say. */
  end(r: Runner, began: number): void {
    const hector = this.has('hector');
    if (!hector || hector === r || r.out || r.place !== null || isOver(this.race)) return;
    if (Math.abs(r.pos - began) <= 1 && this.power('hector')) {
      this.move(hector, 2);
      this.noticed('hector');
    }
  }
}

export const die = (rng: Rng) => 1 + Math.min(5, Math.floor(rng() * 6));

/** Nothing to choose this turn: down, or too busy admiring himself. */
export function mustWait(race: Race, r: Runner): 'down' | 'proud' | null {
  if (r.down) return 'down';
  const front = leaders(race);
  if (r.racer === 'swift' && front.length === 1 && front[0] === r && r.pos > 0) return 'proud';
  return null;
}

/** What this racer may do instead of just rolling. */
export function choices(race: Race, r: Runner): ('roll' | 'walk' | 'tunnel' | 'swap' | 'pull')[] {
  const others = running(race).filter((x) => x !== r);
  if (r.racer === 'edna') return ['roll', 'walk'];
  if (r.racer === 'doug' && !others.some((x) => Math.abs(x.pos - r.pos) <= 1)) return ['roll', 'tunnel'];
  if (r.racer === 'sue' && others.some((x) => x.pos !== r.pos)) return ['roll', 'swap'];
  if (r.racer === 'mog' && others.some((x) => x.pos !== r.pos)) return ['roll', 'pull'];
  return ['roll'];
}

/** Racers a swap or a pull can name. */
export const targets = (race: Race, r: Runner) => running(race).filter((x) => x !== r && x.pos !== r.pos).map((x) => x.racer);

/** What a stray does, and a player whose time ran out: the sensible thing. */
export function sensible(race: Race, r: Runner): Choice {
  const can = choices(race, r);
  const front = leaders(race).find((x) => x !== r);
  if (can.includes('walk')) return { key: 'walk' };
  if (can.includes('tunnel')) return { key: 'tunnel' };
  if (can.includes('swap') && front && front.pos - r.pos >= 4) return { key: 'swap', target: front.racer };
  if (can.includes('pull') && front && front.pos > r.pos) return { key: 'pull', target: front.racer };
  return { key: 'roll' };
}

// ---- Playing it back --------------------------------------------------------

export interface Shown {
  pos: number;
  down: boolean;
  out: boolean;
  place: number | null;
}

/** Where everybody is, `elapsed` ms into a turn's happenings, and which one is on. */
export function replay(before: readonly Runner[], list: readonly Happening[], elapsed: number) {
  const shown = new Map<RacerId, Shown>(before.map((r) => [r.racer, { pos: r.pos, down: r.down, out: r.out, place: r.place }]));
  let t = 0;
  let index = -1;
  for (let i = 0; i < list.length; i++) {
    const h = list[i];
    if (elapsed < t) break;
    index = i;
    const s = shown.get(h.who);
    if (s) {
      // A move goes a space at a time, so it follows the track; a warp goes straight there.
      if (h.t === 'warp') s.pos = h.to;
      if (h.t === 'move') {
        const d = Math.abs(h.to - h.from);
        const hop = Math.min(1_400, d * 190) / Math.max(1, d);
        s.pos = h.from + Math.sign(h.to - h.from) * Math.min(d, 1 + Math.floor((elapsed - t) / hop));
      }
      if (h.t === 'down') s.down = true;
      if (h.t === 'up') s.down = false;
      if (h.t === 'out') s.out = true;
      if (h.t === 'finish') s.place = h.place;
    }
    t += happeningMs(h);
  }
  const over = elapsed >= t;
  return { shown, index: over ? -1 : index, over };
}

export const shout = (id: RacerId) => RACERS[id].shout;
