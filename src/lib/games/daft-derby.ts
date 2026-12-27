// Daft Derby — the rules, as pure functions over a room (the Snap Happy shape).
//
// Four races. First everybody picks a team, taking turns at the racers laid
// out on the TV; before each race everybody secretly sends one of theirs to
// the line. A turn is one roll of the die, but every racer breaks the rules in
// its own way (./daft-derby-race). The first two home score, and later races
// are worth more. Strays make up the numbers when few are playing.
//
// Inspired by the roll-and-move race games where every racer has a power; the
// racers, their words and the drawings are ours.

import { GameError, isDifficulty, DIFFICULTIES, type Difficulty, type PlayerStatus, type Rng } from './tap-duel';
import { RACERS, RACER_IDS, type RacerId } from './daft-derby-racers';
import {
  MOST_TURNS,
  Turn,
  choices,
  die,
  get,
  isOver,
  mustWait,
  running,
  sensible,
  showMs,
  targets,
  type Choice,
  type Happening,
  type Race,
  type Runner,
  type TrackId,
} from './daft-derby-race';

export { GameError, isDifficulty, DIFFICULTIES };
export type { Difficulty, PlayerStatus, Rng };

export type Phase = 'lobby' | 'countdown' | 'draft' | 'lineup' | 'race' | 'result' | 'finished' | 'closed';

export const maxPlayers = 8;
export const minPlayers = 1;
export const LOBBY_MS = 15 * 60_000;
export const COUNTDOWN_MS = 3_000;
export const DRAFT_MS = 30_000;
export const LINEUP_MS = 30_000;
/** The runners are shown on the line before the first roll. */
export const LINE_MS = 5_000;
export const TURN_MS = 15_000;
/** A stray, or somebody who has gone, thinks for this long. */
export const STRAY_MS = 900;
export const RESULT_MS = 14_000;
export const FINISHED_MS = 10 * 60_000;
/** After what happened has been shown, a breath before the next turn. */
const BREATH_MS = 500;
/** Fewest racers on the track. */
export const FEWEST = 4;
/** What first and second are worth, race by race. */
export const PRIZES = [
  [3, 1],
  [4, 2],
  [5, 2],
  [6, 3],
] as const;
const TRACK_ORDER: TrackId[] = ['lane', 'wild', 'lane', 'wild'];

export interface Player {
  id: string;
  name: string;
  status: PlayerStatus;
  score: number;
  wins: number;
  /** Picked and still to run. */
  team: RacerId[];
  /** Sent to the line this race, in secret until everybody has. */
  sent: RacerId | null;
}

export interface TurnState {
  /** Goes up with every change the TV should start playing from the top. */
  seq: number;
  who: RacerId;
  /** `ready`: to choose. `rolled`: keep it, or not. `showing`: what happened. */
  stage: 'line' | 'ready' | 'rolled' | 'showing';
  roll: number | null;
  rerolls: number;
  /** Everybody as they stood before `list`. */
  before: Runner[];
  list: Happening[];
  since: number;
  /** Where the racer began its turn. */
  began: number;
}

export interface Room {
  id: string;
  game: 'daft-derby';
  difficulty: Difficulty;
  hostId: string;
  phase: Phase;
  players: Player[];
  races: number;
  raceNumber: number;
  draft: { market: RacerId[]; taken: Record<string, string>; order: string[]; at: number } | null;
  deck: RacerId[];
  race: Race | null;
  turn: TurnState | null;
  /** The last race's places, for the result page. */
  podium: { racer: RacerId; playerId: string | null; place: number; points: number }[];
  /** Who runs first next: whoever came last. */
  firstId: string | null;
  phaseEndsAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export function player(id: string, name: string, status: PlayerStatus): Player {
  return { id, name, status, score: 0, wins: 0, team: [], sent: null };
}

export const joined = (room: Room) => room.players.filter((p) => p.status === 'joined');

function find(room: Room, playerId: string): Player {
  const p = room.players.find((x) => x.id === playerId);
  if (!p) throw new GameError(403, 'You are not in this game.');
  return p;
}

function playing(room: Room, playerId: string): Player {
  const p = find(room, playerId);
  if (p.status !== 'joined') throw new GameError(403, 'You are not playing this game.');
  return p;
}

export function createRoom(input: {
  id: string;
  host: { id: string; name: string };
  invite: { id: string; name: string }[];
  difficulty: Difficulty;
  options?: Record<string, unknown>;
  now: number;
}): Room {
  const invited = input.invite.filter((p, i, all) => p.id !== input.host.id && all.findIndex((q) => q.id === p.id) === i);
  if (invited.length > maxPlayers - 1) throw new GameError(400, `Up to ${maxPlayers} players.`);
  return {
    id: input.id,
    game: 'daft-derby',
    difficulty: input.difficulty,
    hostId: input.host.id,
    phase: 'lobby',
    players: [player(input.host.id, input.host.name, 'joined'), ...invited.map((p) => player(p.id, p.name, 'invited'))],
    races: input.options?.races === 2 ? 2 : 4,
    raceNumber: 0,
    draft: null,
    deck: [],
    race: null,
    turn: null,
    podium: [],
    firstId: null,
    phaseEndsAt: input.now + LOBBY_MS,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export const about = (room: Room) => `${room.races} races`;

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

/** A racer whose player has gone runs on as a stray; so do turns at the draft. */
export function leave(room: Room, playerId: string, now: number): void {
  const p = find(room, playerId);
  if (p.status !== 'joined') return;
  p.status = 'left';
  room.updatedAt = now;
  if (room.phase === 'lobby' && playerId === room.hostId) return close(room, now);
  const rest = joined(room);
  if (!rest.length) return close(room, now);
  if (playerId === room.hostId) room.hostId = rest[0].id;
  // Nobody should wait for them: whatever is on now moves along at once.
  const waiting =
    (room.phase === 'draft' && picker(room) === playerId) ||
    (room.phase === 'race' && room.turn && room.turn.stage !== 'showing' && room.turn.stage !== 'line' && ownerOf(room, room.turn.who) === null);
  if (waiting) room.phaseEndsAt = Math.min(room.phaseEndsAt ?? now, now + STRAY_MS);
  if (room.phase === 'lineup' && rest.every((x) => x.sent)) room.phaseEndsAt = now;
}

function close(room: Room, now: number): void {
  room.phase = 'closed';
  room.phaseEndsAt = null;
  room.updatedAt = now;
}

export function start(room: Room, playerId: string, now: number): void {
  if (playerId !== room.hostId) throw new GameError(403, 'Only the host can start.');
  if (room.phase !== 'lobby') throw new GameError(409, 'That game has already started.');
  for (const p of room.players) if (p.status === 'invited') p.status = 'declined';
  room.phase = 'countdown';
  room.phaseEndsAt = now + COUNTDOWN_MS;
  room.updatedAt = now;
}

export function again(room: Room, playerId: string, now: number): void {
  if (playerId !== room.hostId) throw new GameError(403, 'Only the host can start another.');
  if (room.phase !== 'finished') throw new GameError(409, 'This game is still going.');
  for (const p of room.players) Object.assign(p, player(p.id, p.name, p.status === 'joined' ? 'joined' : 'invited'));
  Object.assign(room, {
    phase: 'lobby',
    raceNumber: 0,
    draft: null,
    deck: [],
    race: null,
    turn: null,
    podium: [],
    firstId: null,
    phaseEndsAt: now + LOBBY_MS,
    createdAt: now,
    updatedAt: now,
  } satisfies Partial<Room>);
}

function shuffled<T>(xs: readonly T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- Picking a team ---------------------------------------------------------

/** Strays each race needs for a proper field. */
const strays = (players: number) => Math.max(0, FEWEST - players);

function beginDraft(room: Room, now: number, rng: Rng): void {
  const n = joined(room).length;
  // Eight people cannot have four each from thirty-one: a big table runs three.
  room.races = Math.min(room.races, Math.floor(RACER_IDS.length / (n + strays(n))));
  room.deck = shuffled(RACER_IDS, rng);
  dealMarket(room, shuffled(joined(room), rng).map((p) => p.id), now);
}

/** A round of the draft: two each, down the line and back up it. */
function dealMarket(room: Room, line: string[], now: number): void {
  const need = room.races - Math.max(...joined(room).map((p) => p.team.length));
  const each = Math.min(2, need);
  const order = each === 2 ? [...line, ...[...line].reverse()] : line;
  room.draft = { market: room.deck.splice(0, order.length), taken: {}, order, at: 0 };
  room.phase = 'draft';
  room.phaseEndsAt = now + DRAFT_MS;
  room.updatedAt = now;
}

export const picker = (room: Room) => (room.draft ? (room.draft.order[room.draft.at] ?? null) : null);

function takeRacer(room: Room, id: RacerId, now: number): void {
  const d = room.draft!;
  const who = d.order[d.at];
  d.taken[id] = who;
  room.players.find((p) => p.id === who)!.team.push(id);
  d.at++;
  room.updatedAt = now;
  if (d.at < d.order.length) {
    const next = room.players.find((p) => p.id === d.order[d.at]);
    // The last one left is nobody's choice.
    const only = d.market.length - Object.keys(d.taken).length === 1;
    room.phaseEndsAt = now + (next?.status === 'joined' && !only ? DRAFT_MS : STRAY_MS + 600);
    return;
  }
  if (joined(room).some((p) => p.team.length < room.races)) dealMarket(room, [...new Set(d.order)].reverse(), now);
  else beginLineup(room, now);
}

export function pick(room: Room, playerId: string, input: { racer: unknown }, now: number): void {
  playing(room, playerId);
  const d = room.draft;
  if (room.phase !== 'draft' || !d) throw new GameError(409, 'The picking is over.');
  if (picker(room) !== playerId) throw new GameError(409, 'It is not your turn to pick.');
  const id = input.racer as RacerId;
  if (!d.market.includes(id)) throw new GameError(400, 'Pick one of the racers on the TV.');
  if (d.taken[id]) throw new GameError(409, `${RACERS[id].name} has gone.`);
  takeRacer(room, id, now);
}

// ---- To the line --------------------------------------------------------------

function beginLineup(room: Room, now: number): void {
  room.phase = 'lineup';
  room.draft = null;
  room.raceNumber++;
  for (const p of room.players) p.sent = null;
  room.phaseEndsAt = now + LINEUP_MS;
  room.updatedAt = now;
  // The last race runs itself: everybody has one racer left.
  for (const p of joined(room)) if (p.team.length === 1) p.sent = p.team[0];
  if (joined(room).every((p) => p.sent)) room.phaseEndsAt = now + 2_500;
}

export function send(room: Room, playerId: string, input: { racer: unknown }, now: number): void {
  const p = playing(room, playerId);
  if (room.phase !== 'lineup') throw new GameError(409, 'The racers are already on the line.');
  const id = input.racer as RacerId;
  if (!p.team.includes(id)) throw new GameError(400, 'Send one of your own racers.');
  p.sent = id;
  room.updatedAt = now;
  if (joined(room).every((x) => x.sent)) room.phaseEndsAt = now + 700;
}

function beginRace(room: Room, now: number, rng: Rng): void {
  const on = joined(room);
  const runners: Runner[] = [];
  for (const p of on) {
    const racer = p.sent ?? p.team[Math.min(p.team.length - 1, Math.floor(rng() * p.team.length))];
    p.sent = racer;
    p.team = p.team.filter((x) => x !== racer);
    runners.push({ racer, playerId: p.id, pos: 0, down: false, out: false, place: null });
  }
  for (let i = strays(on.length); i > 0; i--) {
    const racer = room.deck.shift();
    if (racer) runners.push({ racer, playerId: null, pos: 0, down: false, out: false, place: null });
  }
  const at = Math.max(0, runners.findIndex((r) => r.playerId === room.firstId));
  room.race = { track: TRACK_ORDER[(room.raceNumber - 1) % TRACK_ORDER.length], runners, at, turns: 0 };
  room.phase = 'race';
  room.podium = [];
  room.turn = {
    seq: (room.turn?.seq ?? 0) + 1,
    who: runners[at].racer,
    stage: 'line',
    roll: null,
    rerolls: 0,
    before: structuredClone(runners),
    list: [],
    since: now,
    began: 0,
  };
  room.phaseEndsAt = now + LINE_MS;
  room.updatedAt = now;
}

// ---- A turn ---------------------------------------------------------------------

/** The player whose choice this racer's turn is; null when it plays itself. */
export function ownerOf(room: Room, racer: RacerId): string | null {
  const id = room.race?.runners.find((r) => r.racer === racer)?.playerId ?? null;
  return id && room.players.some((p) => p.id === id && p.status === 'joined') ? id : null;
}

function beginTurn(room: Room, now: number): void {
  const race = room.race!;
  const r = race.runners[race.at];
  room.turn = {
    seq: room.turn!.seq + 1,
    who: r.racer,
    stage: 'ready',
    roll: null,
    rerolls: 0,
    before: structuredClone(race.runners),
    list: [],
    since: now,
    began: r.pos,
  };
  const waits = ownerOf(room, r.racer) !== null && !mustWait(race, r);
  room.phaseEndsAt = now + (waits ? TURN_MS : STRAY_MS);
  room.updatedAt = now;
}

function turnFor(room: Room): Turn {
  return new Turn(room.race!, (racer, n) => {
    const p = room.players.find((x) => x.id === get(room.race!, racer).playerId);
    if (p) p.score += n;
  });
}

function showing(room: Room, list: Happening[], now: number): void {
  const t = room.turn!;
  t.stage = 'showing';
  t.list = list;
  t.since = now;
  t.seq++;
  room.phaseEndsAt = now + showMs(list) + BREATH_MS;
  room.updatedAt = now;
}

function doTurn(room: Room, choice: Choice, now: number, rng: Rng): void {
  const race = room.race!;
  const t = room.turn!;
  const r = get(race, t.who);
  const turn = turnFor(room);
  // Read before anything moves: what he sees is what the TV shows.
  const wait = mustWait(race, r);
  turn.begin(r);
  if (r.out || r.place !== null || isOver(race)) return showing(room, turn.list, now);
  if (wait) {
    if (wait === 'down') {
      r.down = false;
      turn.list.push({ t: 'up', who: r.racer });
    } else if (turn.power('swift')) {
      turn.list.push({ t: 'stay', who: r.racer });
      turn.noticed('swift');
    }
    turn.end(r, t.began);
    return showing(room, turn.list, now);
  }
  if (choice.key === 'walk' && turn.power('edna')) {
    turn.move(r, 5);
    turn.noticed('edna');
  } else if (choice.key === 'tunnel' && turn.power('doug')) {
    turn.move(r, 6);
    turn.noticed('doug');
  } else if (choice.key === 'swap' && turn.power('sue')) {
    const other = get(race, choice.target);
    const [mine, theirs] = [r.pos, other.pos];
    turn.warp(r, theirs);
    turn.warp(other, mine);
    turn.noticed('sue');
  } else {
    if (choice.key === 'pull' && turn.power('mog')) {
      turn.warp(get(race, choice.target), r.pos);
      turn.noticed('mog');
    }
    return rollOnce(room, turn, now, rng);
  }
  turn.end(r, t.began);
  showing(room, turn.list, now);
}

/** The die, and then either a choice about it or what it does. */
function rollOnce(room: Room, turn: Turn, now: number, rng: Rng): void {
  const t = room.turn!;
  const r = get(room.race!, t.who);
  const n = die(rng);
  t.roll = n;
  turn.list.push({ t: 'roll', who: r.racer, n });
  const asks = r.racer === 'nan' || (r.racer === 'nigel' && t.rerolls < 2);
  if (!asks) return settleRoll(room, turn, false, now);
  t.stage = 'rolled';
  t.list = turn.list;
  t.since = now;
  t.seq++;
  room.phaseEndsAt = now + showMs(turn.list) + (ownerOf(room, r.racer) ? TURN_MS : STRAY_MS);
  room.updatedAt = now;
}

function settleRoll(room: Room, turn: Turn, doubled: boolean, now: number): void {
  const t = room.turn!;
  const r = get(room.race!, t.who);
  const rolled = t.roll!;
  if (!turn.heard(r, rolled)) {
    if (doubled) turn.power('nan');
    turn.main(r, turn.worth(r, doubled ? rolled * 2 : rolled));
    if (doubled) {
      turn.trip(r);
      turn.noticed('nan');
    }
  }
  turn.end(r, t.began);
  showing(room, turn.list, now);
}

/** After a roll that can be argued with: `keep`, `again` (Nigel) or `double` (Nan). */
function decide(room: Room, key: 'keep' | 'reroll' | 'double', now: number, rng: Rng): void {
  const t = room.turn!;
  // The TV has shown the roll already: play on from where things stand now.
  t.before = structuredClone(room.race!.runners);
  const turn = turnFor(room);
  if (key === 'reroll') {
    t.rerolls++;
    turn.power('nigel');
    turn.noticed('nigel');
    if (isOver(room.race!)) return showing(room, turn.list, now);
    return rollOnce(room, turn, now, rng);
  }
  settleRoll(room, turn, key === 'double', now);
}

/**
 * The racer's player presses something. `rng` is real chance here: a move has
 * none passed in, and a roll must not be guessable from the phone.
 */
export function act(room: Room, playerId: string, input: { seq: unknown; key: unknown; target: unknown }, now: number, rng: Rng = Math.random): void {
  playing(room, playerId);
  const t = room.turn;
  const race = room.race;
  if (room.phase !== 'race' || !t || !race || t.seq !== input.seq) throw new GameError(409, 'That turn has gone.');
  if (ownerOf(room, t.who) !== playerId) throw new GameError(409, 'It is not your turn.');
  const r = get(race, t.who);
  if (t.stage === 'rolled') {
    const ok = input.key === 'keep' || (input.key === 'reroll' && r.racer === 'nigel') || (input.key === 'double' && r.racer === 'nan');
    if (!ok) throw new GameError(400, 'You cannot do that now.');
    return decide(room, input.key as 'keep' | 'reroll' | 'double', now, rng);
  }
  if (t.stage !== 'ready' || mustWait(race, r)) throw new GameError(409, 'Wait for your turn.');
  const can = choices(race, r) as string[];
  if (typeof input.key !== 'string' || !can.includes(input.key)) throw new GameError(400, 'You cannot do that now.');
  if (input.key === 'swap' || input.key === 'pull') {
    const target = input.target as RacerId;
    if (!targets(race, r).includes(target)) throw new GameError(400, 'Pick a racer somewhere else on the track.');
    return doTurn(room, { key: input.key, target }, now, rng);
  }
  doTurn(room, { key: input.key as 'roll' | 'walk' | 'tunnel' }, now, rng);
}

/** A turn nobody is making: a stray's, somebody's who has gone, or whose time ran out. */
function playItself(room: Room, now: number, rng: Rng): void {
  const t = room.turn!;
  const r = get(room.race!, t.who);
  if (t.stage === 'ready') return doTurn(room, sensible(room.race!, r), now, rng);
  if (r.racer === 'nigel') return decide(room, t.roll! <= 3 ? 'reroll' : 'keep', now, rng);
  decide(room, t.roll! >= 4 ? 'double' : 'keep', now, rng);
}

function nextTurn(room: Room, now: number): void {
  const race = room.race!;
  race.turns++;
  if (isOver(race) || race.turns >= MOST_TURNS) return endRace(room, now);
  do race.at = (race.at + 1) % race.runners.length;
  while (race.runners[race.at].out || race.runners[race.at].place !== null);
  beginTurn(room, now);
}

function endRace(room: Room, now: number): void {
  const race = room.race!;
  // Called off after too long: whoever is in front takes what is going.
  const order = [...running(race)].sort((a, b) => b.pos - a.pos);
  if (race.turns >= MOST_TURNS) {
    let place = race.runners.filter((r) => r.place !== null).length;
    for (const r of order) if (place < 2) r.place = ++place;
  }
  const prize = PRIZES[room.raceNumber - 1 + (4 - room.races)];
  room.podium = race.runners
    .filter((r) => r.place !== null)
    .sort((a, b) => a.place! - b.place!)
    .map((r) => ({ racer: r.racer, playerId: r.playerId, place: r.place!, points: prize[r.place! - 1] ?? 0 }));
  for (const w of room.podium) {
    const p = room.players.find((x) => x.id === w.playerId);
    if (!p) continue;
    p.score += w.points;
    if (w.place === 1) p.wins++;
  }
  const sid = race.runners.find((r) => r.racer === 'sid' && !r.out && r.place === null && r.pos < 15);
  if (sid) {
    room.podium.push({ racer: 'sid', playerId: sid.playerId, place: 0, points: 3 });
    const p = room.players.find((x) => x.id === sid.playerId);
    if (p) p.score += 3;
  }
  const losers = race.runners.filter((r) => r.playerId && r.place === null).sort((a, b) => Number(b.out) - Number(a.out) || a.pos - b.pos);
  room.firstId = losers[0]?.playerId ?? null;
  room.phase = 'result';
  room.phaseEndsAt = now + RESULT_MS;
  room.updatedAt = now;
}

export function advance(room: Room, now: number, rng: Rng): boolean {
  if (!Number.isFinite(now)) return false;
  let changed = false;
  for (let guard = 0; guard < 600; guard++) {
    const due = deadline(room);
    if (due === null || due > now) break;
    changed = true;
    switch (room.phase) {
      case 'lobby':
      case 'finished':
        close(room, due);
        break;
      case 'countdown':
        beginDraft(room, due, rng);
        break;
      case 'draft': {
        const left = room.draft!.market.filter((id) => !room.draft!.taken[id]);
        takeRacer(room, left[Math.min(left.length - 1, Math.floor(rng() * left.length))], due);
        break;
      }
      case 'lineup':
        beginRace(room, due, rng);
        break;
      case 'race':
        if (room.turn!.stage === 'line') beginTurn(room, due);
        else if (room.turn!.stage === 'showing') nextTurn(room, due);
        else playItself(room, due, rng);
        break;
      case 'result':
        if (room.raceNumber >= room.races) {
          room.phase = 'finished';
          room.phaseEndsAt = due + FINISHED_MS;
          room.updatedAt = due;
        } else beginLineup(room, due);
        break;
      default:
        return changed;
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
  wins: number;
}

/** Most points first; a tie goes to more races won. */
export function standings(room: Room): Standing[] {
  return room.players
    .filter((p) => p.status === 'joined' || p.score > 0)
    .map((p) => ({ id: p.id, name: p.name, score: p.score, wins: p.wins }))
    .sort((a, b) => b.score - a.score || b.wins - a.wins);
}

export function winners(list: Standing[]): string[] {
  if (!list.length || list[0].score <= 0) return [];
  return list.filter((s) => s.score === list[0].score && s.wins === list[0].wins).map((s) => s.id);
}

/** The room as the TV sees it. Who is on the line stays secret until the race. */
export function toScreen(room: Room, now: number) {
  const finished = room.phase === 'finished';
  const table = finished ? standings(room) : null;
  const secret = room.phase === 'lineup';
  return {
    id: room.id,
    game: room.game,
    difficulty: room.difficulty,
    phase: room.phase,
    races: room.races,
    raceNumber: room.raceNumber,
    prize: room.raceNumber ? PRIZES[room.raceNumber - 1 + (4 - room.races)] : null,
    nextTrack: TRACK_ORDER[Math.max(0, room.raceNumber - 1) % TRACK_ORDER.length],
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      score: p.score,
      isHost: p.id === room.hostId,
      team: p.team,
      ready: secret && p.sent !== null,
    })),
    draft: room.draft && room.phase === 'draft' ? { market: room.draft.market, taken: room.draft.taken, pickerId: picker(room), order: room.draft.order.slice(room.draft.at) } : null,
    race:
      room.race && (room.phase === 'race' || room.phase === 'result')
        ? { track: room.race.track, runners: room.race.runners }
        : null,
    turn: room.phase === 'race' ? room.turn : null,
    podium: room.phase === 'result' ? room.podium : [],
    phaseEndsAt: room.phaseEndsAt,
    standings: table,
    winnerIds: table ? winners(table) : [],
    serverNow: now,
  };
}

/** A phone sees the TV's room, and what its own player holds and may do. */
export function toWire(room: Room, meId: string, now: number) {
  const me = room.players.find((p) => p.id === meId);
  const t = room.turn;
  const mine = room.phase === 'race' && !!t && !!room.race && ownerOf(room, t.who) === meId;
  const r = mine ? get(room.race!, t!.who) : null;
  let options: string[] = [];
  if (r && t!.stage === 'ready' && !mustWait(room.race!, r)) options = choices(room.race!, r);
  if (r && t!.stage === 'rolled') options = r.racer === 'nan' ? ['keep', 'double'] : ['keep', 'reroll'];
  return {
    ...toScreen(room, now),
    hostId: room.hostId,
    meId,
    mine: {
      sent: me?.sent ?? null,
      racer: room.phase === 'race' || room.phase === 'result' ? (me?.sent ?? null) : null,
      options,
      targets: r && options.some((o) => o === 'swap' || o === 'pull') ? targets(room.race!, r) : [],
    },
  };
}

export type WireRoom = ReturnType<typeof toWire>;
export type ScreenRoom = ReturnType<typeof toScreen>;
