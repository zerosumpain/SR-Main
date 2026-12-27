// Biscuit Raid — the rules, as pure functions over a room (the Snap Happy shape).
//
// A push-your-luck game for the TV. The family are mice on a night raid: five
// nights along the larder shelf, all together, turning over one thing at a
// time. Food is shared out among everybody still on the shelf (what will not
// divide stays there); a danger is only a scare the first time it turns up in
// a night, and the end of the night the second time, when everybody still out
// drops what they were carrying. After each thing everybody secretly picks:
// creep on, or run home with what they have. Most crumbs after five nights wins.
//
// The fun is in not knowing, so the secrets are kept by PHASE, never by the
// screens' good manners. While something is under the bowl (`creep`) no wire
// holds it; while choices are being made and the drum rolls (`choose`, `hush`)
// a wire says who has decided and never what. What each screen may show and
// what it has been told are the same thing.

import { GameError, isDifficulty, DIFFICULTIES, type Difficulty, type PlayerStatus, type Rng } from './tap-duel';

export { GameError, isDifficulty, DIFFICULTIES };
export type { Difficulty, PlayerStatus, Rng };

/**
 * lobby → countdown → for each night: `night` (its title), then round and
 * round `creep` (the bowl rattles) → `reveal` → `choose` → `hush` (all in,
 * drum roll) → `decide` (choices shown, runners go home), until `dawn`
 * (nobody left out) or `bust` (caught) → finished.
 */
export type Phase =
  | 'lobby'
  | 'countdown'
  | 'night'
  | 'creep'
  | 'reveal'
  | 'choose'
  | 'hush'
  | 'decide'
  | 'dawn'
  | 'bust'
  | 'finished'
  | 'closed';

export const NIGHTS = 5;
export const maxPlayers = 8;
export const minPlayers = 1;
export const LOBBY_MS = 15 * 60_000;
/** Long enough to read the three rules on the TV before the first night. */
export const COUNTDOWN_MS = 9_000;
export const NIGHT_MS = 4_000;
export const CREEP_MS = 1_900;
export const REVEAL_MS = 2_600;
export const HUSH_MS = 1_500;
export const DECIDE_MS = 4_000;
export const DAWN_MS = 6_000;
export const BUST_MS = 8_000;
export const FINISHED_MS = 10 * 60_000;

/** How long there is to pick: relaxed, normal, brisk. */
export const CHOOSE_MS: Record<Difficulty, number> = { easy: 20_000, medium: 12_000, hard: 7_000 };
const PACE_LABEL: Record<Difficulty, string> = { easy: 'relaxed', medium: 'steady', hard: 'brisk' };

/** What is on the shelf to eat (drawn by `RaidThing.svelte`), and the crumbs in each helping of it. */
export const FOODS = {
  raisins: { label: 'Spilt raisins', crumbs: [3, 5] },
  oats: { label: 'A drift of oats', crumbs: [4, 7] },
  crust: { label: 'A toast crust', crumbs: [6, 8] },
  rind: { label: 'A cheese rind', crumbs: [9, 11] },
  walnut: { label: 'Half a walnut', crumbs: [10, 13] },
  ginger: { label: 'A ginger biscuit', crumbs: [12, 14] },
  shortbread: { label: 'A shortbread finger', crumbs: [15, 16] },
  pie: { label: 'The end of a pie', crumbs: [18] },
} as const;
export type Food = keyof typeof FOODS;

/** One is added each night, and only a mouse running home alone can carry it. */
export const TREATS = {
  cherry: { label: 'A glacé cherry', crumbs: 6 },
  tart: { label: 'A jam tart', crumbs: 8 },
  bun: { label: 'An iced bun', crumbs: 10 },
  eclair: { label: 'A chocolate éclair', crumbs: 12 },
  cake: { label: 'The birthday cake', crumbs: 15 },
} as const;
export type Treat = keyof typeof TREATS;
/** The order they join the deck, night by night. */
export const TREAT_IDS = Object.keys(TREATS) as Treat[];

export const DANGERS = {
  cat: { label: 'The cat', short: 'Cat' },
  trap: { label: 'The mousetrap', short: 'Trap' },
  broom: { label: 'The broom', short: 'Broom' },
  torch: { label: 'The torch', short: 'Torch' },
  creak: { label: 'The creaky floorboard', short: 'Creak' },
} as const;
export type Danger = keyof typeof DANGERS;
export const DANGER_IDS = Object.keys(DANGERS) as Danger[];
export const DANGER_COPIES = 3;

export type Card =
  | { id: string; kind: 'food'; thing: Food; crumbs: number }
  | { id: string; kind: 'treat'; thing: Treat; crumbs: number }
  | { id: string; kind: 'danger'; thing: Danger };

/** A card once it is face up: a food also says how it was shared. */
export type Turned = Card & { each?: number; among?: number };

export type Choice = 'on' | 'home';

/** One mouse's choice, once everybody's are shown. */
export interface Decided {
  playerId: string;
  choice: Choice;
  /** What they had gathered, their share of the leftovers, and treats carried off: banked together. */
  haul: number;
  share: number;
  treats: number;
  banked: number;
}

export interface Bust {
  danger: Danger;
  lost: { playerId: string; crumbs: number }[];
  /** Who ran home at the very last chance: the near miss. */
  escaped: string[];
}

export interface Night {
  number: number;
  /** Added to the deck tonight. */
  treat: Treat;
  /** Face down, next first. NEVER on a wire. */
  deck: Card[];
  turned: Turned[];
  /** Leftover crumbs nobody could divide. */
  shelf: number;
  treatsOnShelf: Treat[];
  /** Which decision this is, so a late tap cannot land on the next one. */
  step: number;
  /** Secret until `decide`. */
  choices: Record<string, Choice>;
  decision: Decided[] | null;
  bust: Bust | null;
  /** Dawn only: what they would have met next. */
  next: Card | null;
  banked: number;
  lost: number;
}

export interface Player {
  id: string;
  name: string;
  status: PlayerStatus;
  /** Which mouse (0–7): its colour and its place on the shelf. -1 until the game starts. */
  seat: number;
  /** The jar at home: safe, and the score. */
  score: number;
  /** Carried tonight, not yet safe. */
  haul: number;
  /** Still out on the shelf tonight. */
  out: boolean;
  /** Most crumbs brought home in one night, and nights caught. */
  bestNight: number;
  caught: number;
}

export interface Room {
  id: string;
  game: 'biscuit-raid';
  difficulty: Difficulty;
  hostId: string;
  phase: Phase;
  players: Player[];
  nights: number;
  night: Night | null;
  /** Every card still in the game; shuffled into a new deck each night. */
  larder: Card[];
  phaseEndsAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export function player(id: string, name: string, status: PlayerStatus): Player {
  return { id, name, status, seat: -1, score: 0, haul: 0, out: false, bestNight: 0, caught: 0 };
}

export function joined(room: Room): Player[] {
  return room.players.filter((p) => p.status === 'joined');
}

/** The mice still on the shelf tonight. */
export function stillOut(room: Room): Player[] {
  return room.players.filter((p) => p.status === 'joined' && p.out);
}

function find(room: Room, playerId: string): Player {
  const p = room.players.find((x) => x.id === playerId);
  if (!p) throw new GameError(403, 'You are not in this game.');
  return p;
}

/** The full larder before the first night: the food and three of every danger. */
export function stock(): Card[] {
  const food = (Object.keys(FOODS) as Food[]).flatMap((thing) =>
    FOODS[thing].crumbs.map((crumbs): Card => ({ id: `${thing}-${crumbs}`, kind: 'food', thing, crumbs })),
  );
  const dangers = DANGER_IDS.flatMap((thing) =>
    Array.from({ length: DANGER_COPIES }, (_, i): Card => ({ id: `${thing}-${i + 1}`, kind: 'danger', thing })),
  );
  return [...food, ...dangers];
}

export function createRoom(input: {
  id: string;
  host: { id: string; name: string };
  invite: { id: string; name: string }[];
  difficulty: Difficulty;
  now: number;
}): Room {
  const invited = input.invite.filter((p, i, all) => p.id !== input.host.id && all.findIndex((q) => q.id === p.id) === i);
  if (invited.length > maxPlayers - 1) throw new GameError(400, `Up to ${maxPlayers} players.`);
  return {
    id: input.id,
    game: 'biscuit-raid',
    difficulty: input.difficulty,
    hostId: input.host.id,
    phase: 'lobby',
    players: [player(input.host.id, input.host.name, 'joined'), ...invited.map((p) => player(p.id, p.name, 'invited'))],
    nights: NIGHTS,
    night: null,
    larder: stock(),
    phaseEndsAt: input.now + LOBBY_MS,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function about(room: Room): string {
  return `${room.nights} nights · ${PACE_LABEL[room.difficulty]}`;
}

export function join(room: Room, playerId: string, now: number): void {
  const p = find(room, playerId);
  if (p.status === 'joined') return;
  if (room.phase !== 'lobby') throw new GameError(409, 'That game has already started.');
  p.status = 'joined';
  room.updatedAt = now;
}

export function decline(room: Room, playerId: string, now: number): void {
  const p = find(room, playerId);
  if (p.status !== 'invited') return;
  p.status = 'declined';
  room.updatedAt = now;
}

/** Leaving mid-night drops what they carried back on the shelf, for whoever runs home next. */
export function leave(room: Room, playerId: string, now: number): void {
  const p = find(room, playerId);
  if (p.status !== 'joined') return;
  p.status = 'left';
  room.updatedAt = now;
  const n = room.night;
  if (n && p.out) {
    n.shelf += p.haul;
    p.haul = 0;
    p.out = false;
    delete n.choices[playerId];
  }
  if (room.phase === 'lobby' && playerId === room.hostId) {
    close(room, now);
    return;
  }
  const rest = joined(room);
  if (rest.length === 0) {
    close(room, now);
    return;
  }
  if (playerId === room.hostId) room.hostId = rest[0].id;
  // They may have been the last one out, or the only one not to have picked.
  if (room.phase === 'creep' || room.phase === 'reveal' || room.phase === 'choose' || room.phase === 'hush') {
    if (stillOut(room).length === 0) dawn(room, now);
    else if (room.phase === 'choose' && everyonePicked(room)) enter(room, 'hush', now, HUSH_MS);
  }
}

function close(room: Room, now: number): void {
  room.phase = 'closed';
  room.phaseEndsAt = null;
  room.updatedAt = now;
}

function enter(room: Room, phase: Phase, now: number, ms: number): void {
  room.phase = phase;
  room.phaseEndsAt = now + ms;
  room.updatedAt = now;
}

export function start(room: Room, playerId: string, now: number): void {
  if (playerId !== room.hostId) throw new GameError(403, 'Only the host can start.');
  if (room.phase !== 'lobby') throw new GameError(409, 'That game has already started.');
  for (const p of room.players) if (p.status === 'invited') p.status = 'declined';
  joined(room).forEach((p, i) => (p.seat = i % maxPlayers));
  enter(room, 'countdown', now, COUNTDOWN_MS);
}

export function again(room: Room, playerId: string, now: number): void {
  if (playerId !== room.hostId) throw new GameError(403, 'Only the host can start another.');
  if (room.phase !== 'finished') throw new GameError(409, 'This game is still going.');
  room.players = room.players.map((p) => player(p.id, p.name, p.status === 'joined' ? 'joined' : 'invited'));
  room.night = null;
  room.larder = stock();
  room.createdAt = now;
  enter(room, 'lobby', now, LOBBY_MS);
}

export function shuffle<T>(xs: readonly T[], rng: Rng): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function beginNight(room: Room, number: number, now: number, rng: Rng): void {
  const treat = TREAT_IDS[(number - 1) % TREAT_IDS.length];
  room.larder.push({ id: treat, kind: 'treat', thing: treat, crumbs: TREATS[treat].crumbs });
  room.night = {
    number,
    treat,
    deck: shuffle(room.larder, rng),
    turned: [],
    shelf: 0,
    treatsOnShelf: [],
    step: 0,
    choices: {},
    decision: null,
    bust: null,
    next: null,
    banked: 0,
    lost: 0,
  };
  for (const p of room.players) {
    p.haul = 0;
    p.out = p.status === 'joined';
  }
  enter(room, 'night', now, NIGHT_MS);
}

const met = (n: Night, danger: Danger) => n.turned.some((c) => c.kind === 'danger' && c.thing === danger);

/** Lift the bowl. */
function turnOver(room: Room, now: number): void {
  const n = room.night!;
  const out = stillOut(room);
  const card = n.deck.shift();
  const justHome = (n.decision ?? []).filter((d) => d.choice === 'home').map((d) => d.playerId);
  n.choices = {};
  n.decision = null;
  n.step++;
  if (!card) {
    // The larder is bare (it cannot happen in five nights): nothing left to risk, so everybody goes home.
    for (const p of out) n.choices[p.id] = 'home';
    settle(room, now);
    return;
  }
  if (card.kind === 'food') {
    const each = Math.floor(card.crumbs / out.length);
    for (const p of out) p.haul += each;
    n.shelf += card.crumbs - each * out.length;
    n.turned.push({ ...card, each, among: out.length });
  } else if (card.kind === 'treat') {
    n.treatsOnShelf.push(card.thing);
    // Once seen it is taken tonight or never: it does not go back in the deck.
    room.larder = room.larder.filter((c) => c.id !== card.id);
    n.turned.push(card);
  } else {
    const caught = met(n, card.thing);
    n.turned.push(card);
    if (caught) {
      bust(room, card, justHome, now);
      return;
    }
  }
  enter(room, 'reveal', now, REVEAL_MS);
}

function bust(room: Room, card: Card & { kind: 'danger' }, escaped: string[], now: number): void {
  const n = room.night!;
  const lost = stillOut(room).map((p) => ({ playerId: p.id, crumbs: p.haul }));
  for (const p of stillOut(room)) {
    n.lost += p.haul;
    p.haul = 0;
    p.out = false;
    p.caught++;
  }
  n.bust = { danger: card.thing, lost, escaped };
  room.larder = room.larder.filter((c) => c.id !== card.id);
  enter(room, 'bust', now, BUST_MS);
}

function dawn(room: Room, now: number): void {
  const n = room.night!;
  n.choices = {};
  // Tonight's deck is finished with, so what was coming may be shown: the "phew", or the "oh no".
  n.next = n.deck[0] ?? null;
  enter(room, 'dawn', now, DAWN_MS);
}

function everyonePicked(room: Room): boolean {
  const n = room.night!;
  return stillOut(room).every((p) => n.choices[p.id]);
}

/** A mouse makes up its mind, or changes it: open until the choices are shown. */
export function choose(room: Room, playerId: string, input: { night: unknown; step: unknown; choice: unknown }, now: number): void | boolean {
  const p = find(room, playerId);
  if (p.status !== 'joined') throw new GameError(403, 'You are not playing this game.');
  const n = room.night;
  if (!n || (room.phase !== 'choose' && room.phase !== 'hush') || input.night !== n.number || input.step !== n.step) {
    throw new GameError(409, 'Too late — the choices are in.');
  }
  if (!p.out) throw new GameError(409, 'You are already home for tonight.');
  if (input.choice !== 'on' && input.choice !== 'home') throw new GameError(400, 'Creep on or run home?');
  if (n.choices[playerId] === input.choice) return false;
  n.choices[playerId] = input.choice;
  room.updatedAt = now;
  if (room.phase === 'choose' && everyonePicked(room)) enter(room, 'hush', now, HUSH_MS);
}

/** Show the choices: runners share the leftovers and bank; a lone one takes the treats too. Silence creeps on. */
function settle(room: Room, now: number): void {
  const n = room.night!;
  const out = stillOut(room);
  const runners = out.filter((p) => n.choices[p.id] === 'home');
  const share = runners.length ? Math.floor(n.shelf / runners.length) : 0;
  const treats = runners.length === 1 ? n.treatsOnShelf.reduce((sum, t) => sum + TREATS[t].crumbs, 0) : 0;
  n.decision = out.map((p) => {
    if (n.choices[p.id] !== 'home') return { playerId: p.id, choice: 'on', haul: p.haul, share: 0, treats: 0, banked: 0 };
    return { playerId: p.id, choice: 'home', haul: p.haul, share, treats, banked: p.haul + share + treats };
  });
  n.shelf -= share * runners.length;
  if (runners.length === 1) n.treatsOnShelf = [];
  for (const d of n.decision) {
    if (d.choice !== 'home') continue;
    const p = find(room, d.playerId);
    p.score += d.banked;
    p.bestNight = Math.max(p.bestNight, d.banked);
    p.haul = 0;
    p.out = false;
    n.banked += d.banked;
  }
  n.choices = {};
  enter(room, 'decide', now, DECIDE_MS);
}

export function advance(room: Room, now: number, rng: Rng): boolean {
  if (!Number.isFinite(now)) return false;
  let changed = false;
  for (let guard = 0; guard < 20; guard++) {
    const due = deadline(room);
    if (due === null || due > now) break;
    changed = true;
    switch (room.phase) {
      case 'lobby':
      case 'finished':
        close(room, due);
        break;
      case 'countdown':
        beginNight(room, 1, due, rng);
        break;
      case 'night':
        enter(room, 'creep', due, CREEP_MS);
        break;
      case 'creep':
        turnOver(room, due);
        break;
      case 'reveal':
        enter(room, 'choose', due, CHOOSE_MS[room.difficulty]);
        break;
      case 'choose':
        enter(room, 'hush', due, HUSH_MS);
        break;
      case 'hush':
        settle(room, due);
        break;
      case 'decide':
        if (stillOut(room).length) enter(room, 'creep', due, CREEP_MS);
        else dawn(room, due);
        break;
      case 'dawn':
      case 'bust': {
        const next = (room.night?.number ?? 0) + 1;
        if (next > room.nights) enter(room, 'finished', due, FINISHED_MS);
        else beginNight(room, next, due, rng);
        break;
      }
    }
  }
  return changed;
}

export function deadline(room: Room): number | null {
  return room.phase === 'closed' ? null : room.phaseEndsAt;
}

export interface Standing {
  id: string;
  name: string;
  score: number;
  bestNight: number;
  caught: number;
}

/** Fullest jar first. A mouse that left the game is not in it. */
export function standings(room: Room): Standing[] {
  return joined(room)
    .map((p) => ({ id: p.id, name: p.name, score: p.score, bestNight: p.bestNight, caught: p.caught }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/** Nobody wins on nothing. Ties share it. */
export function winners(list: Standing[]): string[] {
  if (!list.length || list[0].score <= 0) return [];
  return list.filter((s) => s.score === list[0].score).map((s) => s.id);
}

/**
 * The chance the next thing ends the night: of the `left` things face down,
 * `bad` match a danger already met. A count, from what everybody has seen
 * turned over, never a look at the order.
 */
export function risk(n: Night): { bad: number; left: number } {
  return { bad: n.deck.filter((c) => c.kind === 'danger' && met(n, c.thing)).length, left: n.deck.length };
}

/** The hint in words a child can weigh: "About 1 in 4 chance of trouble". */
export function riskLabel(r: { bad: number; left: number }): string {
  if (r.bad <= 0 || r.left <= 0) return 'Nothing to fear yet';
  const chance = r.bad / r.left;
  if (chance > 0.4) return chance > 0.6 ? 'Trouble is more likely than not' : 'About evens on trouble';
  return `About 1 in ${Math.round(1 / chance)} chance of trouble`;
}

/** What both screens may know: nobody's unshown choice, and nothing about the deck but how many are left. */
function common(room: Room, now: number) {
  const n = room.night;
  const finished = room.phase === 'finished';
  const table = finished ? standings(room) : null;
  return {
    id: room.id,
    game: room.game,
    difficulty: room.difficulty,
    phase: room.phase,
    hostId: room.hostId,
    nights: room.nights,
    players: room.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      seat: p.seat >= 0 ? p.seat : i % maxPlayers,
      score: p.score,
      haul: p.haul,
      out: p.out,
      isHost: p.id === room.hostId,
    })),
    phaseEndsAt: room.phaseEndsAt,
    chooseMs: CHOOSE_MS[room.difficulty],
    night: n
      ? {
          number: n.number,
          treat: n.treat,
          turned: n.turned,
          shelf: n.shelf,
          treatsOnShelf: n.treatsOnShelf,
          step: n.step,
          decidedIds: Object.keys(n.choices),
          decision: room.phase === 'decide' ? n.decision : null,
          bust: n.bust,
          next: n.next,
          risk: risk(n),
          banked: n.banked,
        }
      : null,
    /** How many of each danger are still in the game: a kind down to one cannot catch anybody. */
    dangersLeft: Object.fromEntries(
      DANGER_IDS.map((d) => [d, room.larder.filter((c) => c.kind === 'danger' && c.thing === d).length]),
    ) as Record<Danger, number>,
    standings: table,
    winnerIds: table ? winners(table) : [],
    serverNow: now,
  };
}

/** One phone: the public view, and this player's own choice. */
export function toWire(room: Room, meId: string, now: number) {
  return { ...common(room, now), meId, mine: room.night?.choices[meId] ?? null };
}

export type WireRoom = ReturnType<typeof toWire>;

/** The TV: the public view. */
export function toScreen(room: Room, now: number) {
  return common(room, now);
}

export type ScreenRoom = ReturnType<typeof toScreen>;
