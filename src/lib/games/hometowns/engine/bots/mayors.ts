// The bot mayors (spec §11.2): twelve ways of playing, plus the Spammer of
// §5.22, each a Policy = (view, rng) → Command[] with a session model
// (sessions per day, actions per session). They play through the same move
// API as a phone (applyCommand), read only what a phone sees (view.ts), and
// share one planner (planner.ts), so the differences between them are
// choices, not competence: Balanced and Greedy Taxer lay out the same roads;
// what differs is the tax dial, the services they buy and what they zone.
//
// A bot never needs a move to succeed. The Lab applies its commands in order
// and counts the refusals, which are themselves a balance signal (a Debt
// Spender refused by the debt cap, a Kid refused by an empty purse).
//
// Bots are deterministic: the only randomness is the rng the Lab hands in,
// which is a pure function of the run's seed, the seat and the session.

import { BUILDINGS, ZONE_DEFS, buildingIndex } from '../content';
import { FUNDING_GROUPS, ZONES, Z_FARMS, Z_HOMES, Z_INDUSTRY, Z_LEISURE, Z_OFFICES, Z_SHOPS, type Command, type CoverageKind, type Op, type TownState } from '../types';
import { CAT_ZONE, MAP, lvlLevel, useCat, usePayload } from '../tiles';
import type { Params } from '../params';
import {
  lotScore,
  bestParcel,
  buildingCounts,
  claimSite,
  coverageShare,
  findSite,
  growRoads,
  lensAdd,
  lensOf,
  mapOf,
  pickLots,
  placeCostOf,
  roadOps,
  roadTileCost,
  upgradeCandidates,
  utilityBalance,
  zoneCounts,
  zoneOps,
  type SiteGoal,
  type TownMap,
} from './planner';
import type { BotView } from './view';

/** A uniform draw in [0, 1). Each call advances the bot's own counter-based stream. */
export type BotRng = () => number;

export type Policy = (view: BotView, rng: BotRng) => Command[];

export const BOT_IDS = [
  'balanced',
  'tourist',
  'industrial',
  'suburb',
  'greedy',
  'debt',
  'poacher',
  'hermit',
  'cooperator',
  'kid',
  'weekly',
  'absent',
  'spammer',
] as const;
export type BotId = (typeof BOT_IDS)[number];

/** Names the Lab's command line also accepts (the task list's words for the same bots). */
export const BOT_ALIASES: Record<string, BotId> = { idle: 'absent', 'greedy-tax': 'greedy', greedyTaxer: 'greedy', borrower: 'debt', debtSpender: 'debt' };

export interface SessionModel {
  /** Local hours (Europe/London) of each session; the Lab turns them into instants around the Regional Day. */
  hours: number[];
  /** Commands (other than hello) per session. */
  actions: number;
  /** Only on the County Week day (Sunday's Regional Day). */
  sundaysOnly?: boolean;
  /** Most actions in a whole day (the Kid's three). */
  perDay?: number;
}

/** What makes one bot different from another: dials, not skill. */
export interface Style {
  /** Homes (Town) tax target, basis points; the business rate follows the Town Tax rule (half). */
  homesTax: number;
  /** Lowest and highest homes tax the fiscal adjustment may reach. */
  taxBand: [number, number];
  /** Months of spending kept back from any build. */
  keepMonths: number;
  /** 0 buys only what a checklist demands; 1 keeps every service at its target; > 1 overbuilds. */
  services: number;
  /** Multipliers on meter-driven zoning, ZONE order. */
  zoneMix: number[];
  /** A meter must exceed this before a bot zones for it. */
  meterAt: number;
  power: 'cheap' | 'clean' | 'dirty';
  borrow: boolean;
  tourism: boolean;
  /** Probability of following the top advisor card (Kid 0.6, Balanced 1). */
  advisorFollow: number;
  /** Probability per session of undoing the session's last plan (the Kid). */
  undo: number;
  /** Extra weight on parks (the Kid over-builds them). */
  parks: number;
  /** Zones every free lot as Homes (the Spammer of §5.22). */
  spamHomes: boolean;
  /** Funding level the bot sets (Greedy: Low). */
  funding: 0 | 1 | 2;
  /** Undercuts the lowest sibling's homes tax by this many bp (Poacher), or 0. */
  undercut: number;
  /** Tries the WP3 county moves (links, contracts, adverts) it plays by. */
  county: 'none' | 'cooperate' | 'poach';
  /** Never opens new parcels (the Lab's land-limited towns, G2b). */
  noParcels?: boolean;
  /** Adds a service's upkeep only out of last month's surplus (checklist items and the grids excepted). */
  budgetGuard: boolean;
  /** Takes the Town Loan when a checklist building is out of reach (styles that never borrow otherwise). */
  borrowForChecklist: boolean;
  /** Months until the next session: how far ahead Homes zoning stocks lots (4 for three sessions a day). */
  horizonMonths: number;
  /** Sales tax the bot sets once it can (Town), basis points; absent leaves the default. */
  salesTax?: number;
}

export interface BotDef {
  id: BotId;
  label: string;
  /** The seat's profile: child seats get the child standing-order defaults and 50 bp dials. */
  profile: 'kid' | 'adult';
  sessions: SessionModel;
  /** Plays during the Founding Fortnight too (between sprint taps). */
  sprintPlay: boolean;
  style: Style;
  policy: Policy;
}

// ---- The session context -------------------------------------------------------------------------

interface Ctx {
  v: BotView;
  t: TownState;
  p: Params;
  m: TownMap;
  s: Style;
  rng: BotRng;
  cmds: Command[];
  /** £ still spendable this session. */
  spend: number;
  /** Actions (commands) left. */
  left: number;
  seq: number;
  lastPlan: string | null;
  /**
   * £ set aside this session for a checklist building the purse cannot yet
   * buy (a Secondary School, a Health Centre): other services wait, so the
   * town saves up instead of spending the surplus on small things. Roads and
   * zoning still go ahead, because growth is what pays for it.
   */
  save: number;
  /** True while the checklist is placing: its own buildings may use the savings. */
  forChecklist: boolean;
  /** No new Homes lots this session: the builders are wanted for the Village market's shops. */
  holdHomes: boolean;
  /** Answering a mayor's own question (suggestPlan): the bot's thrift about upkeep and savings does not apply. */
  asked?: boolean;
  /** Power and water plants placed this session (the utility gap is re-read after each, but a session stops at a few). */
  plants: number;
}

const monthlySpend = (t: TownState): number => Math.max(5_000, t.civicMemo?.spending ?? 0);
const monthlyRevenue = (t: TownState): number => Math.max(0, t.civicMemo?.revenue ?? 0);

function newCtx(v: BotView, rng: BotRng, s: Style, actions: number, lens = true): Ctx {
  const t = v.town;
  const keep = s.keepMonths * monthlySpend(t);
  const m = mapOf(t);
  if (lens && t.buildings.length > 1) m.lens = lensOf(t, v.townIndex, v.env, v.now);
  return { v, t, p: v.params, m, s, rng, cmds: [], spend: Math.max(0, t.money.reserves - keep), left: actions, seq: 0, lastPlan: null, save: 0, forChecklist: false, holdHomes: false, plants: 0 };
}

const id = (c: Ctx, tag: string) => `${c.v.seat}:${c.v.now}:${c.seq++}:${tag}`;

/** Queues a build plan (split into chunks the move API accepts) if the session can afford it. */
function build(c: Ctx, ops: Op[], cost: number, tag: string): boolean {
  if (ops.length === 0 || c.left <= 0 || cost > c.spend) return false;
  const max = c.p.build.maxOps;
  for (let k = 0; k < ops.length; k += max) {
    const planId = id(c, tag);
    c.cmds.push({ type: 'build', planId, plan: ops.slice(k, k + max) });
    c.lastPlan = planId;
  }
  c.spend -= cost;
  c.left -= 1;
  return true;
}

function push(c: Ctx, cmd: Command): void {
  if (c.left <= 0) return;
  c.cmds.push(cmd);
  c.left -= 1;
}

const unlocked = (t: TownState, bid: string): boolean => {
  const def = BUILDINGS[buildingIndex(bid)];
  return !!def && t.tier >= def.tier && !def.free && !(def.unique && t.buildings.some((b) => BUILDINGS[b[0]]?.id === bid));
};

const ESSENTIAL_GROUPS = new Set(['power', 'water', 'police', 'fire', 'health', 'civic']);

/** Can last month's surplus carry most of a new building's upkeep, with the town past half its next tier's population? */
function canCarry(c: Ctx, upkeep: number): boolean {
  // A town with two years of spending in the bank can carry anything the checklist asks for; short of
  // that, it waits until it is half way to the next tier and the running surplus covers most of it.
  if (c.t.civicMemo && c.t.money.reserves > 24 * monthlySpend(c.t)) return true;
  if (c.v.pop < 0.5 * NEXT_POP[c.t.tier]) return false;
  if (!c.t.civicMemo) return true;
  return monthlyRevenue(c.t) - monthlySpend(c.t) >= 0.6 * upkeep * c.p.finance.civicUpkeepScale;
}

/** Checklist buildings worth saving up for: one big purchase each, which small spending must not starve. */
const CHECKLIST_SAVE = new Set(['secondarySchool', 'healthCentre', 'library', 'university', 'railStation', 'clockTower', 'grandPier', 'townLandmark', 'busDepot']);

/** Places one catalogue item at the best site for its goal. */
function place(c: Ctx, bid: string, goal: SiteGoal, tag = bid): boolean {
  if (!unlocked(c.t, bid)) return false;
  const def = BUILDINGS[buildingIndex(bid)];
  if (c.t.money.helper && !ESSENTIAL_GROUPS.has(def.group)) return false;
  const cost = placeCostOf(c.t, bid, c.p);
  if (c.left <= 0) return false;
  // Power and water never wait for savings: a brownout costs more than it saves.
  const utility = def.group === 'power' || def.group === 'water';
  const saved = c.forChecklist || utility ? 0 : c.save;
  // A careful mayor adds running costs only out of a running surplus; the checklist and the grids come first.
  if (!c.asked && c.s.budgetGuard && !c.forChecklist && !utility && c.t.civicMemo && monthlyRevenue(c.t) - monthlySpend(c.t) < def.upkeep * c.p.finance.civicUpkeepScale) return false;
  // A big checklist building waits until the town is well on the way to its next tier and the running
  // surplus can carry most of its upkeep: bought early, a Secondary School's upkeep sinks a small Town.
  if (!c.asked && c.forChecklist && CHECKLIST_SAVE.has(bid) && !canCarry(c, def.upkeep)) return false;
  if (cost > c.spend - saved) {
    // A checklist building the town cannot afford yet: save for it (§7's items are the way up).
    if (c.forChecklist && CHECKLIST_SAVE.has(bid)) c.save = Math.max(c.save, cost);
    return false;
  }
  // A checklist building with nowhere free to go clears a few farms or small homes for it, as a mayor would.
  const site = findSite(c.m, bid, goal) ?? (c.forChecklist && goal.kind === 'cover' ? findSite(c.m, bid, goal, true) : null);
  if (!site) return false;
  claimSite(c.m, bid, site);
  lensAdd(c.m, bid, site);
  const ops: Op[] = (site.clear ?? []).map((i) => ({ op: 'bulldoze' as const, rect: [i % MAP, (i - (i % MAP)) / MAP, 1, 1] as [number, number, number, number] }));
  ops.push({ op: 'place', id: bid, x: site.x, y: site.y, rot: site.rot });
  return build(c, ops, cost, bid);
}

// ---- Roads and zones -------------------------------------------------------------------------------

const roadKind = (t: TownState) => (t.tier >= 1 ? 'street' : 'lane') as 'street' | 'lane';

/** Zones `n` lots of `zone`, growing roads first when free lots run short. */
function zone(c: Ctx, z: number, n: number, score?: (i: number) => number): number {
  if (n <= 0 || c.left <= 0) return 0;
  const def = ZONE_DEFS[z];
  if (c.t.tier < def.unlock || c.t.tier > def.zoneUntil) return 0;
  const ops: Op[] = [];
  let cost = 0;
  const free = zoneCounts(c.m).freeLots;
  if (free < n + 4) {
    const kind = roadKind(c.t);
    const want = Math.ceil((n + 4 - free) / 3) + 2;
    const g = growRoads(c.m, Math.min(40, want), kind, c.spend * 0.8, c.p);
    if (g.tiles.length) {
      ops.push(...roadOps(g.tiles, kind));
      cost += g.cost;
    }
  }
  const lots = pickLots(c.m, z, n, score);
  if (lots.length === 0 && ops.length === 0) return 0;
  ops.push(...zoneOps(lots, ZONES[z]));
  cost += lots.length * c.p.build.zonePerTile;
  return build(c, ops, cost, `zone-${ZONES[z]}`) ? lots.length : 0;
}

/** Workforce per resident a Homes capacity implies (participation 0.85 of Workers and 0.72 of Parents, §5.9). */
const WORKFORCE_SHARE = 0.47;

/** Monthly construction starts the Builders cap allows (§5.2). */
const builders = (c: Ctx) => c.p.develop.buildersBase + c.v.pop / c.p.develop.buildersPer;

/** Workers without a job (the town's own people numbers, §5.9), as a share of the workforce. */
function unemployment(t: TownState): { rate: number; count: number } {
  const pm = t.peopleMemo;
  if (!pm) return { rate: 0, count: 0 };
  let u = 0;
  let jobs = 0;
  for (let h = 0; h < 3; h++) {
    u += pm.unemployed[h] ?? 0;
    jobs += pm.jobs[h] ?? 0;
  }
  return { rate: u / Math.max(1, u + jobs), count: u };
}

/**
 * Jobs for the workers (the Town and City checklists want unemployment at
 * most 10%). A careful mayor keeps the job slots zoned ahead of the homes:
 * the workforce the homes will hold (built and under way) against the job
 * slots the business zones will hold. The short side is zoned in whichever
 * of shops or industry is wanted more, and only while that meter is not
 * falling: lots zoned against a negative meter still grow, and swing it
 * further down.
 */
function jobs(c: Ctx): void {
  const u = unemployment(c.t);
  const counts = zoneCounts(c.m);
  const cap = counts.capacity;
  // A mayor away for a week plans for the homes after a week of level-ups (cottages to houses, 8 to 20 people).
  const ahead = c.s.horizonMonths > 12 ? 2 : 1;
  const workforce = WORKFORCE_SHARE * cap[Z_HOMES] * ahead;
  const slots = cap[Z_SHOPS] + cap[Z_LEISURE] + cap[Z_INDUSTRY] + cap[Z_OFFICES] + cap[Z_FARMS];
  const short = Math.max(1.05 * workforce - slots, u.rate > 0.06 ? u.count : 0);
  if (short < 10) return;
  const ind = c.t.meters[5] * c.s.zoneMix[Z_INDUSTRY];
  const shp = c.t.meters[3] * c.s.zoneMix[Z_SHOPS];
  if (Math.max(ind, shp) <= -5) return;
  const z = ind > shp ? Z_INDUSTRY : Z_SHOPS;
  const perLot = z === Z_INDUSTRY ? 10 : 6;
  const want = Math.min(30 * ahead, Math.ceil(short / perLot)) - counts.emptyLots[z];
  const got = zone(c, z, want);
  // A town that has run out of land turns farmland over to work that employs more people per tile.
  if (got < want && zoneCounts(c.m).freeLots < 6) rezoneFarms(c, z, Math.min(12, want - got));
  // A week's work is not all in one trade: the other sector takes a share while its bar is not falling.
  const other = z === Z_INDUSTRY ? Z_SHOPS : Z_INDUSTRY;
  if (ahead > 1 && Math.min(ind, shp) > -30) zone(c, other, Math.min(20, Math.ceil(short / (2 * (other === Z_INDUSTRY ? 10 : 6)))) - counts.emptyLots[other]);
}

/** Rezones up to `n` farm tiles (bulldozing any farm on them) as zone `z`, best lots for `z` first. */
function rezoneFarms(c: Ctx, z: number, n: number): number {
  if (n <= 0 || c.left <= 0 || c.t.tier > ZONE_DEFS[z].zoneUntil) return 0;
  const cand: [number, number][] = [];
  const noHalo = new Uint8Array(0); // the industry halo only steers Homes lots
  for (let i = 0; i < MAP * MAP; i++) {
    const u = c.m.use[i];
    if (useCat(u) !== CAT_ZONE || usePayload(u) !== Z_FARMS || c.m.claimed[i] || !c.m.reach[i]) continue;
    cand.push([lotScore(c.m, z, i, noHalo), i]);
  }
  if (cand.length === 0) return 0;
  cand.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const tiles = cand.slice(0, n).map(([, i]) => i);
  const ops: Op[] = [];
  for (const i of tiles) {
    c.m.claimed[i] = 1;
    const rect: [number, number, number, number] = [i % MAP, (i - (i % MAP)) / MAP, 1, 1];
    if (lvlLevel(c.m.lvl[i]) > 0) ops.push({ op: 'bulldoze', rect });
    ops.push({ op: 'dezone', rect });
  }
  ops.push(...zoneOps(tiles, ZONES[z]));
  return build(c, ops, tiles.length * c.p.build.zonePerTile, `rezone-${ZONES[z]}`) ? tiles.length : 0;
}

/** The business meter of a zone (ZONE order; -1 for Homes). */
const ZONE_METER_OF = [-1, 3, 4, 5, 6, 7];

/**
 * Rezones up to `n` empty lots of trades nobody is building (their bar at or below zero) as zone
 * `z`, best lots for `z` first: when a full town's bar for one trade is pinned high while lots
 * zoned for another stand empty, the mayor repaints them. Homes lots are left alone.
 */
function rezoneIdle(c: Ctx, z: number, n: number): number {
  if (n <= 0 || c.left <= 0 || c.t.tier > ZONE_DEFS[z].zoneUntil) return 0;
  const cand: [number, number][] = [];
  const noHalo = new Uint8Array(0);
  for (let i = 0; i < MAP * MAP; i++) {
    const u = c.m.use[i];
    if (useCat(u) !== CAT_ZONE || c.m.claimed[i] || !c.m.reach[i] || lvlLevel(c.m.lvl[i]) > 0 || !c.m.free[i]) continue;
    const from = usePayload(u);
    if (from === z || from === Z_HOMES || c.t.meters[ZONE_METER_OF[from]] > 0) continue;
    cand.push([lotScore(c.m, z, i, noHalo), i]);
  }
  if (cand.length === 0) return 0;
  cand.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const tiles = cand.slice(0, n).map(([, i]) => i);
  const ops: Op[] = [];
  for (const i of tiles) {
    c.m.claimed[i] = 1;
    ops.push({ op: 'dezone', rect: [i % MAP, (i - (i % MAP)) / MAP, 1, 1] });
  }
  ops.push(...zoneOps(tiles, ZONES[z]));
  return build(c, ops, tiles.length * c.p.build.zonePerTile, `rezone-${ZONES[z]}`) ? tiles.length : 0;
}

/** The Homes bar a player acts on: the highest tier tick that is not hatched as unreachable (A9). */
function homesMeter(c: Ctx): number {
  const cap = c.p.meters.unreachableCap;
  let best = c.t.meters[0];
  for (let h = 1; h < 3; h++) if (Math.abs(c.t.meters[h] - cap) > 0.5) best = Math.max(best, c.t.meters[h]);
  return best;
}

/**
 * Meter-driven zoning. Homes keep enough empty lots in stock for the
 * builders until the next session (the style's horizon), scaled by how
 * strongly the bar asks. A business zone is topped up in proportion to what
 * already stands: the engine grows any zoned lot whose meter is not well
 * below zero, so zoning a sector far ahead of its demand overshoots it and
 * swings its meter negative (G10's sign changes).
 */
function zoneByMeters(c: Ctx): void {
  const counts = zoneCounts(c.m);
  const B = builders(c);
  const meterOf = (z: number) => (z === Z_HOMES ? homesMeter(c) : c.t.meters[ZONE_METER_OF[z]]);
  const order = [Z_HOMES, Z_SHOPS, Z_INDUSTRY, Z_FARMS, Z_OFFICES, Z_LEISURE];
  // Strongest meter first, so a short session buys what is wanted most.
  order.sort((a, b) => meterOf(b) * c.s.zoneMix[b] - meterOf(a) * c.s.zoneMix[a] || a - b);
  for (const z of order) {
    if (c.left <= 0) return;
    const meter = meterOf(z);
    const mix = c.s.zoneMix[z];
    // A mayor away for a week stocks homes on any bar that is not falling away: by the next session
    // today's +5 has had a week of arrivals behind it.
    const at = z === Z_HOMES && c.s.horizonMonths > 12 ? Math.min(c.s.meterAt, -10) : c.s.meterAt;
    if (mix <= 0 || meter <= at || ((z === Z_HOMES || z === Z_FARMS) && c.holdHomes)) continue;
    const ask = Math.min(1.5, Math.max(0.5, meter / 40)) * mix;
    const built = counts.zoned[z] - counts.emptyLots[z];
    // Homes for people with no work to go to only fill the town with the unhappy: hold back while
    // unemployment is high, or while the zoned job slots trail the workforce the homes will hold.
    const slots = counts.capacity[Z_SHOPS] + counts.capacity[Z_LEISURE] + counts.capacity[Z_INDUSTRY] + counts.capacity[Z_OFFICES] + counts.capacity[Z_FARMS];
    const balance = slots / Math.max(1, WORKFORCE_SHARE * counts.capacity[Z_HOMES]);
    const jobless =
      z === Z_HOMES ? Math.max(0.2, Math.min(1, 1 - 5 * (unemployment(c.t).rate - 0.08), (balance - 0.75) / 0.25)) : 1;
    const stock = z === Z_HOMES ? Math.ceil(B * c.s.horizonMonths * 0.6 * ask * jobless) + 2 : Math.ceil((0.15 * built + 3) * ask * (c.s.horizonMonths > 12 ? 3 : 1)) + 1;
    const n = Math.min(c.s.horizonMonths > 12 ? 80 : 40, stock - counts.emptyLots[z]);
    if (n <= 0) continue;
    const got = zone(c, z, n);
    // Out of land with the bar asking loudly: repaint lots of trades that are not growing.
    if (z !== Z_HOMES && got < n && meter > 60 && zoneCounts(c.m).freeLots < 6) rezoneIdle(c, z, Math.min(12, n - got));
  }
}

// ---- Utilities -------------------------------------------------------------------------------------------

interface PlantOption {
  id: string;
  kind: 'power' | 'water';
  amount: number;
  dirty: boolean;
  clean: boolean;
}

const PLANTS: PlantOption[] = [
  { id: 'windmill', kind: 'power', amount: 300, dirty: false, clean: true },
  { id: 'generator', kind: 'power', amount: 600, dirty: true, clean: false },
  { id: 'windTurbine', kind: 'power', amount: 1500, dirty: false, clean: true },
  { id: 'solarFarm', kind: 'power', amount: 8000, dirty: false, clean: true },
  { id: 'gasPlant', kind: 'power', amount: 20000, dirty: false, clean: false },
  { id: 'coalPlant', kind: 'power', amount: 20000, dirty: true, clean: false },
  { id: 'well', kind: 'water', amount: 300, dirty: false, clean: true },
  { id: 'waterTower', kind: 'water', amount: 3000, dirty: false, clean: true },
  { id: 'pumpingStation', kind: 'water', amount: 25000, dirty: false, clean: true },
  { id: 'waterWorks', kind: 'water', amount: 100000, dirty: false, clean: true },
];

/** The plant that closes `gap` at the lowest five-year cost, by the style's taste (coal for the dirty, wind and sun for the clean). */
function choosePlant(c: Ctx, kind: 'power' | 'water', gap: number, need: number): string | null {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const o of PLANTS) {
    if (o.kind !== kind || !unlocked(c.t, o.id)) continue;
    if (o.id === 'coalPlant' && c.t.policies.some((q) => q.card === 'greenEnergyPledge')) continue;
    const def = BUILDINGS[buildingIndex(o.id)];
    const cost = placeCostOf(c.t, o.id, c.p);
    if (cost > c.spend) continue;
    // Plan for the town's growth, not just today's gap, and for five years of upkeep (a plant lasts):
    // judged on the gap alone, a stream of small generators beats every proper power station.
    const useful = Math.min(o.amount, Math.max(gap * 1.5, need * 0.4));
    let score = (cost + 60 * def.upkeep) / Math.max(1, useful);
    if (c.s.power === 'dirty' && o.dirty) score *= 0.6;
    if (c.s.power === 'clean' && !o.clean) score *= 1.8;
    if (c.s.power === 'cheap' && o.id === 'coalPlant') score *= 1.25;
    if (score < bestScore) {
      bestScore = score;
      best = o.id;
    }
  }
  return best;
}

/** Keeps power and water ahead of demand (§3.5): two plants a session, four when a checklist item needs the grids. */
function utilities(c: Ctx, force = false): void {
  for (let k = 0; k < 2 && c.left > 0 && c.plants < (force ? 4 : 2); k++) {
    // A hamlet's cottages develop without power or water, and level up to L2 only with both (§3.5):
    // plan for what stands, not the next level, until the purse can afford it.
    const u = utilityBalance(c.m, c.p, c.t.tier > 0 || c.t.money.reserves > 150_000);
    const margin = force ? 1.3 : 1.15;
    const pGap = u.powerNeed * margin + 40 - u.powerSupply;
    const wGap = u.waterNeed * margin + 40 - u.waterSupply;
    if (pGap <= 0 && wGap <= 0) return;
    const kind = pGap > 0 && (wGap <= 0 || pGap / Math.max(1, u.powerNeed) >= wGap / Math.max(1, u.waterNeed)) ? 'power' : 'water';
    const gap = kind === 'power' ? pGap : wGap;
    const pick = choosePlant(c, kind, gap, kind === 'power' ? u.powerNeed : u.waterNeed);
    if (!pick || !place(c, pick, { kind: 'edge' })) return;
    c.plants++;
  }
}

// ---- Services ----------------------------------------------------------------------------------------------

/** The bigger of two buildings once the town has outgrown the smaller. */
function sized(t: TownState, pop: number, small: string, big: string, at: number): string {
  return unlocked(t, big) && pop >= at ? big : small;
}

const childrenOf = (t: TownState) => t.people[6] + t.people[7] + t.people[8];

function seatsOf(t: TownState, groups: string[]): number {
  let s = 0;
  for (const b of t.buildings) {
    const def = BUILDINGS[b[0]];
    if (def && groups.includes(def.group)) s += def.seats ?? 0;
  }
  return s;
}

function capacityOf(t: TownState, group: string): number {
  let s = 0;
  for (const b of t.buildings) {
    const def = BUILDINGS[b[0]];
    if (def && def.group === group) s += def.capacity ?? 0;
  }
  return s;
}

/** Population of the next tier (§7), for the readiness push before a promotion. */
const NEXT_POP = [300, 2000, 15000, 80000, Infinity];

/**
 * A town within reach of its next tier keeps every checklist service with headroom, so one bad month
 * cannot break the two-day hold. A mayor who will not be back for days builds for the town it will be
 * by then: its homes grow out of today's coverage before the next session.
 */
const readiness = (c: Ctx) => (c.s.horizonMonths > 12 ? 1.3 : c.v.pop >= 0.6 * NEXT_POP[c.t.tier] ? 1.15 : 1);

/** One service, kept at its target coverage of homes and capacity. Returns true if it built. */
function service(c: Ctx, what: 'police' | 'fire' | 'health' | 'park' | 'primary' | 'secondary' | 'fun' | 'culture' | 'transit', boost = 1): boolean {
  const t = c.t;
  const pop = c.v.pop;
  const k = boost * readiness(c);
  // Coverage aims a little past the checklist's line for that service (§7: police 50%, fire and
  // surgeries 70% of homes), scaled by the style: covering every last home with small posts is
  // what sinks a Village's budget.
  const line = what === 'police' ? 0.5 : what === 'fire' || what === 'health' || what === 'park' ? 0.7 : 0.6;
  const target = Math.min(0.95, (line + 0.1) * c.s.services * k);
  // Capacity for the people the zoned homes will hold by the next session (a week of level-ups for a
  // weekly mayor), not just today's.
  const planned = c.s.horizonMonths > 12 ? Math.max(pop, 2 * zoneCounts(c.m).capacity[Z_HOMES]) : pop;
  const need = planned * 1.2 * c.s.services * k;
  // Near a promotion, coverage is kept further past the line: homes levelling up crowd a small
  // post's capacity and thin its field, and the checklist must hold on two Regional Days.
  const margin = readiness(c) > 1 ? 6 : 2;
  switch (what) {
    case 'police': {
      if (t.tier < 1) return false;
      const bid = sized(t, pop, 'constablePost', 'policeStation', 2500);
      if (coverageShare(c.m, 'police', margin) < target || capacityOf(t, 'police') < need) return place(c, bid, { kind: 'cover', cover: 'police' });
      return false;
    }
    case 'fire': {
      if (t.tier < 1) return false;
      const bid = sized(t, pop, 'fireVolunteers', 'fireStation', 1500);
      if (coverageShare(c.m, 'fire', margin) < target || capacityOf(t, 'fire') < need) return place(c, bid, { kind: 'cover', cover: 'fire' });
      return false;
    }
    case 'health': {
      if (t.tier < 1) return false;
      const bid = sized(t, pop, 'surgery', 'healthCentre', 3000);
      if (coverageShare(c.m, 'health', margin) < target || capacityOf(t, 'health') < need) return place(c, bid, { kind: 'cover', cover: 'health' });
      return false;
    }
    case 'park': {
      const bid = t.tier >= 1 ? 'park' : c.rng() < 0.5 ? 'villageGreen' : 'pocketPark';
      const share = Math.max(coverageShare(c.m, 'nature'), coverageShare(c.m, 'fun'));
      if (share < Math.min(0.95, target * c.s.parks)) return place(c, bid, { kind: 'cover', cover: 'nature' });
      return false;
    }
    case 'primary': {
      const kids = childrenOf(t);
      const seats = seatsOf(t, ['primary']);
      if (seats >= kids * 1.1 * c.s.services * k && seats > 0) return false;
      const bid = t.tier >= 2 ? 'primarySchool' : t.tier >= 1 ? 'villageSchool' : 'schoolHouse';
      return place(c, bid, { kind: 'cover', cover: 'school' }) || place(c, bid, { kind: 'central' });
    }
    case 'secondary': {
      if (t.tier < 2) return false;
      const seats = seatsOf(t, ['secondary']);
      if (seats >= childrenOf(t) * 0.45 * c.s.services * k && seats > 0) return false;
      return place(c, 'secondarySchool', { kind: 'cover', cover: 'school' }) || place(c, 'secondarySchool', { kind: 'central' });
    }
    case 'fun': {
      if (t.tier < 1) return false;
      const bid = t.tier >= 2 && pop > 4000 ? (unlocked(t, 'sportsPitches') ? 'sportsPitches' : 'playground') : 'playground';
      if (coverageShare(c.m, 'fun') < target) return place(c, bid, { kind: 'cover', cover: 'fun' });
      return false;
    }
    case 'culture': {
      const n = buildingCounts(t);
      if (t.tier >= 1 && !n.communityHall) return place(c, 'communityHall', { kind: 'central' });
      if (t.tier >= 2 && !n.library) return place(c, 'library', { kind: 'central' });
      if (t.tier >= 2 && !n.museum && (c.s.tourism || pop > 8000)) return place(c, 'museum', { kind: 'central' });
      if (t.tier >= 3 && !n.theatre && (c.s.tourism || pop > 30000)) return place(c, 'theatre', { kind: 'central' });
      return false;
    }
    case 'transit': {
      if (t.tier < 2) return false;
      const n = buildingCounts(t);
      if (!n.busDepot) return place(c, 'busDepot', { kind: 'central' });
      if (coverageShare(c.m, 'transit') < Math.max(0.45, target * 0.6)) return place(c, 'busStop', { kind: 'cover', cover: 'transit' });
      return false;
    }
  }
}

/** Attractions for the Tourist (and anyone with money to spare at the higher tiers). */
function attraction(c: Ctx): boolean {
  const t = c.t;
  const n = buildingCounts(t);
  const order: [string, SiteGoal][] = [
    ['viewpoint', { kind: 'central' }],
    ['botanicGarden', { kind: 'central' }],
    ['museum', { kind: 'central' }],
    ['cinema', { kind: 'central' }],
    ['swimmingPool', { kind: 'central' }],
    ['theatre', { kind: 'central' }],
    ['clockTower', { kind: 'central' }],
    ['grandPier', { kind: 'central' }],
    ['stadium', { kind: 'central' }],
    ['townLandmark', { kind: 'central' }],
  ];
  for (const [bid, goal] of order) if (!n[bid] && unlocked(t, bid) && place(c, bid, goal)) return true;
  return false;
}

/** Has this session already planned a `bid` (its moves are not applied until the session ends)? */
const planned = (c: Ctx, bid: string): boolean => c.cmds.some((x) => x.type === 'build' && x.plan.some((o) => o.op === 'place' && o.id === bid));

/** The next tier's checklist (§7): each unmet item mapped to the move that meets it. */
function checklist(c: Ctx): void {
  c.forChecklist = true;
  try {
    checklistItems(c);
  } finally {
    c.forChecklist = false;
  }
}

function checklistItems(c: Ctx): void {
  for (const item of c.v.checklist) {
    if (item.met || c.left <= 0) continue;
    switch (item.id) {
      case 'water90':
      case 'power95':
        utilities(c, true);
        break;
      case 'market': {
        const n = zoneCounts(c.m);
        const shops = n.zoned[Z_SHOPS];
        if (shops < 8) zone(c, Z_SHOPS, 8 - shops);
        // The builders take the most wanted lots first (§5.2), and a hamlet's Homes and Farms bars
        // are the highest: once the hamlet has its 300 people in sight, new homes and farms would
        // take the market's builders. (A mayor away for days cannot hold them back that long.)
        if (shops - n.emptyLots[Z_SHOPS] < 6 && c.v.pop >= 240 && c.s.horizonMonths <= 12) c.holdHomes = true;
        break;
      }
      case 'school':
        if (!seatsOf(c.t, ['primary']) && !planned(c, 'schoolHouse')) service(c, 'primary', 2);
        break;
      case 'green70':
        service(c, 'park', 1.3);
        break;
      case 'surgery70':
        service(c, 'health', 1.3);
        break;
      case 'police50':
        service(c, 'police', 1.1);
        break;
      case 'fire70':
        service(c, 'fire', 1.3);
        break;
      case 'primary80':
        service(c, 'primary', 1.2);
        break;
      case 'secondary75':
        service(c, 'secondary', 1.2);
        break;
      case 'jobs90':
        zone(c, c.t.meters[5] > c.t.meters[3] ? Z_INDUSTRY : Z_SHOPS, 6);
        break;
      case 'healthCentre':
        place(c, 'healthCentre', { kind: 'cover', cover: 'health' }) || place(c, 'healthCentre', { kind: 'central' });
        break;
      case 'libraryMuseum':
        place(c, 'library', { kind: 'central' });
        break;
      case 'bus40':
        service(c, 'transit', 1);
        break;
      case 'safety60':
        service(c, 'police', 1.3) || place(c, 'youthClub', { kind: 'central' });
        break;
      case 'university':
        place(c, 'university', { kind: 'central' });
        break;
      case 'culture60':
      case 'culture75':
        service(c, 'culture') || attraction(c);
        break;
      case 'transit20':
        if (!buildingCounts(c.t).railStation) place(c, 'railStation', { kind: 'central' });
        else service(c, 'transit', 1.4);
        break;
      case 'landmarks2':
        place(c, 'clockTower', { kind: 'central' }) || place(c, 'grandPier', { kind: 'central' }) || place(c, 'townLandmark', { kind: 'central' });
        break;
      case 'pollution45':
        service(c, 'park', 1.5);
        break;
      case 'approval50':
      case 'approval55':
      case 'approval60':
        // A tax cut only when the books can carry it; otherwise jobs and parks do the work.
        if (monthlyRevenue(c.t) > monthlySpend(c.t) && c.t.money.reserves > 3 * monthlySpend(c.t)) taxNudge(c, -50);
        else service(c, 'park', 1.2);
        break;
    }
  }
}

/** The next tier's coverage items and the service that holds each. */
const COVER_ITEMS: Record<string, Parameters<typeof service>[1]> = {
  green70: 'park',
  surgery70: 'health',
  police50: 'police',
  fire70: 'fire',
  primary80: 'primary',
  secondary75: 'secondary',
  bus40: 'transit',
};

/**
 * A mayor who will not be back for a week keeps the next tier's coverage items met for the town it
 * will be by then: an item met today fails on Wednesday once the new streets fill, and the two-day
 * hold needs them all at once. They count as checklist buildings (the savings and the budget guard
 * give way to them).
 */
function prepare(c: Ctx): void {
  c.forChecklist = true;
  try {
    for (const item of c.v.checklist) {
      const what = COVER_ITEMS[item.id];
      if (what && c.left > 0) service(c, what, 1.3);
    }
  } finally {
    c.forChecklist = false;
  }
}

// ---- Advisors ----------------------------------------------------------------------------------------------

/** What each advisor card's one button would have the mayor do (§9.7), as a bot action. */
function followAdvisor(c: Ctx, card: string): boolean {
  const before = c.cmds.length;
  // A card's ghost plan is sized for the player's next visit: a child who plays once a day is offered
  // a day's lots, twice what a mayor who is back in a few hours needs.
  const plan = (n: number) => (c.v.profile === 'kid' ? 2 * n : n);
  // Nobody zones more of a kind whose last lots still stand empty: the card asks again next session,
  // and land zoned for hotels that never come is land the homes cannot have.
  const more = (z: number, n: number): number => (zoneCounts(c.m).emptyLots[z] >= Math.max(8, n) ? 0 : zone(c, z, n));
  switch (card) {
    case 'bramble.power':
    case 'bramble.brownout':
    case 'bramble.water':
      utilities(c, true);
      break;
    case 'mo.jobsWanted':
      // A child taps the tallest of the work bars (Farms too, until Town); a mayor weighs factories against shops.
      more(c.v.profile === 'kid' ? kidJobZone(c) : c.t.meters[5] > c.t.meters[3] ? Z_INDUSTRY : Z_SHOPS, plan(6));
      break;
    case 'mo.homesWanted':
    case 'mo.squeezed':
      if (!c.holdHomes) more(Z_HOMES, plan(8));
      break;
    case 'bramble.shops':
      more(Z_SHOPS, plan(4));
      break;
    case 'bramble.farms':
      more(Z_FARMS, plan(2));
      break;
    case 'bramble.offices':
      more(Z_OFFICES, plan(4));
      break;
    case 'zia.hotels':
    case 'zia.leisure':
      more(Z_LEISURE, plan(4));
      break;
    case 'penny.factoriesPay':
      more(Z_INDUSTRY, plan(4));
      break;
    case 'mo.schools':
    case 'mo.primarySeats':
      service(c, 'primary', 1.3);
      break;
    case 'mo.secondarySeats':
      service(c, 'secondary', 1.3);
      break;
    case 'mo.health':
      service(c, 'health', 1.3);
      break;
    case 'mo.safety':
      service(c, 'police', 1.3);
      break;
    case 'zia.fun':
      service(c, 'fun', 1.3) || service(c, 'park', 1.3);
      break;
    case 'zia.nature':
    case 'bramble.pollution':
      service(c, 'park', 1.3);
      break;
    case 'zia.culture':
      service(c, 'culture');
      break;
    case 'zia.buzz':
    case 'zia.crowded':
    case 'zia.visitorsUnhappy':
      attraction(c);
      break;
    case 'bramble.almostThere':
    case 'bramble.checklist':
      // The card opens the Growth sheet, whose missing items each carry a ghost plan; its population
      // line ("2,000 people: you have 900") carries one for homes.
      checklist(c);
      if (c.s.advisorFollow < 1 && c.cmds.length === before && c.v.pop < NEXT_POP[c.t.tier] && !c.holdHomes) more(Z_HOMES, plan(8));
      break;
    // The cards below open a menu or a lens rather than a ghost plan. A careful mayor reads them and
    // plays the rest of the session; a child taps the button and does the obvious thing there.
    case 'penny.surplus':
      // "We have money to spare": the Build menu, where the Growth sheet's next item is the best buy.
      if (c.s.advisorFollow >= 1) break;
      checklist(c);
      if (c.cmds.length === before && c.v.pop < NEXT_POP[c.t.tier] && !c.holdHomes) more(Z_HOMES, plan(8));
      break;
    case 'mo.homesStar':
      // The Homes lens shows full streets: room for more homes is the fix.
      if (c.s.advisorFollow < 1 && !c.holdHomes) more(Z_HOMES, plan(8));
      break;
    case 'mo.jobsStar':
      if (c.s.advisorFollow < 1) more(c.t.meters[5] > c.t.meters[3] ? Z_INDUSTRY : Z_SHOPS, plan(6));
      break;
    case 'bramble.traffic':
    case 'bramble.commutes':
      upgradeMain(c);
      break;
    case 'penny.reservesLow':
    case 'penny.deficit':
      taxNudge(c, 100);
      break;
    case 'penny.taxHigh':
    case 'mo.taxStar':
      taxNudge(c, -50);
      break;
    case 'mo.unhappy':
    case 'mo.approval':
      service(c, 'park', 1.2) || taxNudge(c, -50);
      break;
    default:
      break;
  }
  return c.cmds.length > before;
}

function upgradeMain(c: Ctx): void {
  if (c.t.tier < 2) return;
  const tiles = upgradeCandidates(c.m, 'avenue', 24);
  if (tiles.length === 0) return;
  let cost = 0;
  for (const i of tiles) cost += roadTileCost(c.m, 'avenue', i, c.p);
  build(c, roadOps(tiles, 'avenue').map((o) => ({ ...(o as Op & { op: 'road' }), op: 'upgrade' as const })), cost, 'avenue');
}

// ---- Taxes and money ---------------------------------------------------------------------------------------

/** The homes tax dial a session wants, from the style and the books. */
function wantedTax(c: Ctx): number {
  const t = c.t;
  let tax = c.s.homesTax;
  if (c.s.undercut > 0) {
    let low = Infinity;
    for (const o of c.v.others) if (o && !o.archived && !o.inFortnight) low = Math.min(low, Math.min(...o.taxes.homes));
    if (Number.isFinite(low)) tax = Math.min(tax, low - c.s.undercut);
  }
  const rev = monthlyRevenue(t);
  const spend = monthlySpend(t);
  const months = t.money.reserves / spend;
  // A tax rise costs approval, and approval is on every checklist: a point while the books only just
  // balance (growth needs a surplus for roads), two when they are really short.
  const net = rev > 0 ? (rev - spend) / rev : 0;
  if (t.tier > 0 && rev > 0 && months < 3 && t.approval > 60) {
    if (net < -0.05 && months < 2) tax += 200;
    else if (net < 0.03) tax += 100;
  }
  if (rev > spend * 1.3 && months > 12) tax -= 50;
  return tax;
}

const snap = (bp: number, step: number) => Math.round(bp / step) * step;

/** Moves the homes tax dial by `delta` within the band (a move only if it changes). */
function taxNudge(c: Ctx, delta: number): void {
  setTax(c, currentHomes(c.t) + delta);
}

const currentHomes = (t: TownState) => Math.round((t.taxes.homes[0] + t.taxes.homes[1] + t.taxes.homes[2]) / 3);

function setTax(c: Ctx, bp: number): void {
  const t = c.t;
  const step = c.v.profile === 'kid' ? c.p.finance.kidStep : c.p.finance.adultStep;
  let v = snap(Math.max(c.s.taxBand[0], Math.min(c.s.taxBand[1], bp)), step);
  if (t.money.helper) v = Math.max(v, snap(t.money.helper.step >= 2 ? 1200 : 1000, step));
  if (v === currentHomes(t) && t.taxes.homes.every((h) => h === t.taxes.homes[0])) return;
  const taxes = t.tier === 0 ? { town: v } : { homes: v, business: snap(Math.min(1200, Math.max(t.money.helper ? 600 : 0, Math.round(v / 2))), step) };
  push(c, { type: 'budget', moveId: id(c, 'tax'), taxes });
}

/** The style's sales tax, once the dial exists (Town, §5.13): the Greedy Taxer's maximum is how the Lab tests that lever. */
function salesTaxDial(c: Ctx): void {
  const want = c.s.salesTax;
  if (want === undefined || c.t.tier < 2 || c.t.taxes.sales === want) return;
  push(c, { type: 'budget', moveId: id(c, 'sales'), taxes: { sales: want } });
}

function funding(c: Ctx): void {
  const want = c.s.funding;
  if (c.t.money.helper && want > 0) return;
  if (c.t.funding.every((f) => f === want)) return;
  const patch: Record<string, 0 | 1 | 2> = {};
  for (const g of Object.keys(FUNDING_GROUPS)) patch[g] = want;
  push(c, { type: 'budget', moveId: id(c, 'fund'), funding: patch });
}

function borrow(c: Ctx): void {
  const t = c.t;
  if (!c.s.borrow || t.money.helper) return;
  const rev = monthlyRevenue(t);
  if (t.tier >= 2 && !t.money.loan && rev > 0) {
    const take = Math.floor(c.p.finance.loanMultiple * rev);
    if (take > 0) {
      push(c, { type: 'loan', moveId: id(c, 'loan'), take });
      c.spend += take;
    }
  }
  if (t.tier >= 3 && t.money.bonds.length < 3 && rev > 0) {
    push(c, { type: 'bond', moveId: id(c, 'bond'), issue: { size: 12, years: 20 } });
    c.spend += 12 * rev;
  }
}

/**
 * The Town Loan for a checklist building the purse cannot reach (§5.13: Penny's golden rule, borrow
 * for things that last): only from Town, with no loan already out, and only when last month ran a
 * surplus that can carry the repayments.
 */
function loanFor(c: Ctx, short: number): boolean {
  const t = c.t;
  if (!c.s.borrowForChecklist || c.s.borrow || t.tier < 2 || t.money.loan || t.money.helper || c.left <= 1) return false;
  const rev = monthlyRevenue(t);
  if (rev <= monthlySpend(t)) return false;
  const take = Math.min(Math.floor(c.p.finance.loanMultiple * rev), Math.ceil((short + monthlySpend(t)) / 1000) * 1000);
  if (take < short) return false;
  push(c, { type: 'loan', moveId: id(c, 'loan'), take });
  c.spend += take;
  return true;
}

/**
 * A weekly mayor's hamlet (§2.3: the fortnight's taps are the only play before Sunday): the Village
 * checklist's buildings first, then enough homes and work to reach 300 people unattended.
 */
function foundingNight(c: Ctx): void {
  const n = buildingCounts(c.t);
  c.forChecklist = true;
  if (!n.schoolHouse) place(c, 'schoolHouse', { kind: 'cover', cover: 'school' }) || place(c, 'schoolHouse', { kind: 'central' });
  c.forChecklist = false;
  if (zoneCounts(c.m).zoned[Z_HOMES] < 36) zone(c, Z_HOMES, 40 - zoneCounts(c.m).zoned[Z_HOMES]);
  c.forChecklist = true;
  // Wells for the homes just zoned: the Village checklist wants water at 90% of homes, and nobody
  // will be here to add one when the cottages fill.
  // (The plan's lots are not on the map until its moves apply, so the need is the hamlet's plan: 40
  // cottages of 8, 20 workshops of 6 and a market of 8 shops of 3.)
  const up = c.p.utilities;
  const u = utilityBalance(c.m, c.p, false);
  const need = Math.max(u.waterNeed, 40 * 8 * up.waterPerResident + 20 * 6 * up.waterPerIndustryJob + 8 * 3 * up.waterPerJob + 20);
  const gap = need * 1.1 - u.waterSupply;
  const well = gap > 0 ? choosePlant(c, 'water', gap, need) : null;
  if (well && place(c, well, { kind: 'edge' })) c.plants++;
  // Greens until 70% of those homes (not just the first dozen) are in reach of one.
  for (let k = 0; k < 2 && Math.max(coverageShare(c.m, 'nature'), coverageShare(c.m, 'fun')) < 0.8; k++)
    if (!place(c, 'villageGreen', { kind: 'cover', cover: 'nature' })) break;
  c.forChecklist = false;
  // Work for the people those homes will hold (about 150 hands): Village approval sinks with
  // unemployment long before Sunday comes round.
  if (zoneCounts(c.m).zoned[Z_INDUSTRY] < 16) zone(c, Z_INDUSTRY, 20 - zoneCounts(c.m).zoned[Z_INDUSTRY]);
}

function parcels(c: Ctx): void {
  // A weekly mayor opens what a week of building will need (every right it holds); a daily one a parcel at a time.
  const most = c.s.horizonMonths > 12 ? c.t.parcelRights : 1;
  let open = c.t.parcels;
  for (let k = 0; k < most; k++) {
    if (c.s.noParcels || c.t.parcelRights - k <= 0 || c.left <= 0) return;
    if (k === 0 && most === 1 && zoneCounts(c.m).freeLots > 60) return;
    const q = bestParcel(c.t, open);
    if (q === null) return;
    if (!build(c, [{ op: 'parcel', p: q }], c.p.build.surveyFee * Math.max(1, c.t.tier), 'parcel')) return;
    open |= 1 << q;
  }
}

// ---- The county moves (WP3) ---------------------------------------------------------------------------------

/** Tries the moves this style plays by; until WP3 lands they are refused and the Lab counts the refusals. */
function countyMoves(c: Ctx): void {
  if (c.s.county === 'none' || c.t.tier < 1) return;
  let target = -1;
  let biggest = -1;
  c.v.others.forEach((o, i) => {
    if (o && !o.archived && !o.inFortnight && o.pop > biggest) {
      biggest = o.pop;
      target = i;
    }
  });
  if (target < 0) return;
  if (c.s.county === 'cooperate') push(c, { type: 'link', moveId: id(c, 'link'), propose: { to: target, kind: 'road', share: 0.5 } });
  else push(c, { type: 'advert', moveId: id(c, 'advert'), target, cohort: 1 });
}

// ---- The Founding Fortnight -----------------------------------------------------------------------------------

/**
 * Bramble's three steps (§1.5, A12) on the bot's lattice: a lane from the
 * County Road, 12 Homes lots beside it, 2 Farms and a Well. Same shape and
 * cost as the tutorial's, laid out so the bot's later roads join it.
 */
export function brambleCommands(v: BotView): Command[] {
  const c = newCtx(v, () => 0.5, STYLES.balanced, 3, false);
  c.spend = v.town.money.reserves;
  const g = growRoads(c.m, 10, 'lane', c.spend, c.p);
  build(c, roadOps(g.tiles, 'lane'), g.cost, 'bramble-lane');
  const homes = pickLots(c.m, Z_HOMES, 12, (i) => -dist(i));
  build(c, zoneOps(homes, 'homes'), 0, 'bramble-homes');
  const farms = pickLots(c.m, Z_FARMS, 2, (i) => -dist(i));
  const ops: Op[] = zoneOps(farms, 'farms');
  const well = findSite(c.m, 'well', { kind: 'edge' });
  if (well) ops.push({ op: 'place', id: 'well', x: well.x, y: well.y, rot: 0 });
  build(c, ops, placeCostOf(v.town, 'well', c.p), 'bramble-farms');
  return c.cmds;
}

/** Distance from the County Road's end (the tutorial paints beside the new lane). */
const dist = (i: number) => {
  const x = i % MAP;
  const y = (i - x) / MAP;
  return Math.abs(x - 32) + 1.5 * Math.abs(y - 44);
};

// ---- Suggestions for a real mayor --------------------------------------------------------------------------

/** Where a catalogue building asked for by name goes: over the homes it does not reach yet, in the middle, or out of the way. */
function goalOf(bid: string): SiteGoal {
  const def = BUILDINGS[buildingIndex(bid)];
  if (def.group === 'power' || def.group === 'water' || def.group === 'freight') return { kind: 'edge' };
  const cover = Object.keys(def.cover ?? {})[0] as CoverageKind | undefined;
  return cover && Number.isFinite(def.radius) && def.radius > 0 ? { kind: 'cover', cover } : { kind: 'central' };
}

const ZONE_SUGGEST: Record<string, [number, number]> = {
  homes: [Z_HOMES, 10], shops: [Z_SHOPS, 6], leisure: [Z_LEISURE, 4], industry: [Z_INDUSTRY, 6], offices: [Z_OFFICES, 4], farms: [Z_FARMS, 4],
};
/** What an advisor's `build:` button means, for the names that are not a catalogue id (advisors.ts). */
const BUILD_SUGGEST: Record<string, Parameters<typeof service>[1]> = {
  school: 'primary', primarySchool: 'primary', secondarySchool: 'secondary', health: 'health', police: 'police', fire: 'fire', park: 'park', culture: 'culture', transit: 'transit',
};
/** The building a service falls back to when its reach is already good and the mayor still asks for one. */
const SERVICE_FALLBACK: Record<string, string[]> = {
  primary: ['primarySchool', 'villageSchool', 'schoolHouse'], secondary: ['secondarySchool'], health: ['healthCentre', 'surgery'],
  police: ['policeStation', 'constablePost'], fire: ['fireStation', 'fireVolunteers'], park: ['park', 'villageGreen', 'pocketPark'],
  culture: ['museum', 'library', 'communityHall'], transit: ['busStop', 'busDepot'], fun: ['playground', 'villageGreen'],
};

function suggestService(c: Ctx, what: Parameters<typeof service>[1]): void {
  if (service(c, what, 1.6)) return;
  for (const bid of SERVICE_FALLBACK[what] ?? []) if (place(c, bid, goalOf(bid)) || place(c, bid, { kind: 'central' })) return;
}

function suggestWork(c: Ctx): void {
  zone(c, kidJobZone(c), 6);
}

function suggestOne(c: Ctx, kind: string, what: string): void {
  if (kind === 'zone' && ZONE_SUGGEST[what]) {
    zone(c, ...ZONE_SUGGEST[what]);
  } else if (kind === 'build') {
    if (what === 'power' || what === 'water') {
      const u = utilityBalance(c.m, c.p, true);
      const need = what === 'power' ? u.powerNeed : u.waterNeed;
      const pick = choosePlant(c, what, Math.max(40, need * 1.3 + 40 - (what === 'power' ? u.powerSupply : u.waterSupply)), need);
      if (pick) place(c, pick, { kind: 'edge' });
    } else if (what === 'attraction') attraction(c);
    else if (what === 'avenue') upgradeMain(c);
    else if (BUILD_SUGGEST[what]) suggestService(c, BUILD_SUGGEST[what]);
    else if (buildingIndex(what) >= 0) place(c, what, goalOf(what)) || place(c, what, { kind: 'central' });
  } else if (kind === 'check') {
    switch (what) {
      case 'people':
        // More homes, unless a tenth of the workers have no job: then the work they would move in for.
        if (unemployment(c.t).rate > 0.1) suggestWork(c);
        else zone(c, Z_HOMES, 10);
        break;
      case 'water90':
        suggestOne(c, 'build', 'water');
        break;
      case 'power95':
        suggestOne(c, 'build', 'power');
        break;
      case 'market':
        zone(c, Z_SHOPS, Math.max(2, 8 - zoneCounts(c.m).zoned[Z_SHOPS]));
        break;
      case 'jobs90':
        suggestWork(c);
        break;
      case 'healthCentre':
      case 'university':
        suggestOne(c, 'build', what);
        break;
      case 'libraryMuseum':
        suggestOne(c, 'build', 'library');
        break;
      case 'approval50':
      case 'approval55':
      case 'approval60':
        // The commonest cause of a cross town is no work; after that, somewhere green to go.
        if (unemployment(c.t).rate > 0.1) suggestWork(c);
        else suggestService(c, 'park');
        break;
      default: {
        const v = { ...c.v, checklist: [{ id: what, met: false }] };
        checklist({ ...c, v });
        if (!c.cmds.length && COVER_ITEMS[what]) suggestService(c, COVER_ITEMS[what]);
      }
    }
  } else if (kind === 'next') {
    // One good next step: the grids, then the checklist, then whatever the bars ask for loudest.
    utilities(c, true);
    for (const item of c.v.checklist) if (!c.cmds.length && !item.met) suggestOne(c, 'check', item.id);
    if (!c.cmds.length) suggestOne(c, 'check', 'people');
  }
}

/**
 * The spot a sensible mayor would pick for one thing, as a ghost plan a real
 * mayor can look at, change or build: `zone:homes`, `build:school`,
 * `build:<catalogue id>`, `check:<checklist item>`, `check:people` or `next`.
 * One session's planner, answering a question; it reads only the mayor's own
 * town. When the town cannot pay for any answer the plan comes back anyway, so
 * the mayor sees what it would cost. Empty: there is nowhere for it, or the
 * town has not unlocked it.
 */
export function suggestPlan(v: BotView, ask: string): Op[] {
  const cut = ask.indexOf(':');
  const kind = cut < 0 ? ask : ask.slice(0, cut);
  const what = cut < 0 ? '' : ask.slice(cut + 1);
  for (const spend of [Math.max(0, v.town.money.reserves), 1e9]) {
    const c = newCtx(v, () => 0.25, STYLES.balanced, 1);
    c.asked = true;
    c.spend = spend;
    suggestOne(c, kind, what);
    const first = c.cmds.find((x) => x.type === 'build');
    if (first && first.type === 'build') return first.plan;
  }
  return [];
}

// ---- The policies ---------------------------------------------------------------------------------------------

/** The full session most styles share; the style's dials make the difference. */
function playSession(v: BotView, rng: BotRng, s: Style, actions: number): Command[] {
  const c = newCtx(v, rng, s, actions);
  setTax(c, wantedTax(c));
  salesTaxDial(c);
  funding(c);
  borrow(c);
  // A hamlet's first want is its market (Bramble's "People want a shop!" at tap 3, §1.5): six
  // shops take months to build, so they go in before the session's actions run out.
  if (v.town.tier === 0 && v.checklist.some((it) => it.id === 'market' && !it.met)) {
    const n = zoneCounts(c.m).zoned[Z_SHOPS];
    // Eight lots for a market of six, topped up only when a lot or two short of six (a single lot
    // is not worth a whole action of a short session).
    if (n < 7) zone(c, Z_SHOPS, 8 - n);
  }
  // The founding evening sets the hamlet up for the Village checklist (school, greens, water, homes and
  // work for 300), and so does any hamlet session of a mayor who will not be back for days.
  if (v.town.tier === 0 && (v.town.sprintLeft > 0 || s.horizonMonths > 12)) foundingNight(c);
  utilities(c);
  // New land before anything else: a survey is cheap, and a town with unused parcel rights and no free lots stalls.
  parcels(c);
  if (s.spamHomes) {
    for (let k = 0; k < 3 && c.left > 0; k++) zone(c, Z_HOMES, 40);
    return finish(c);
  }
  checklist(c);
  if (c.save > c.spend && loanFor(c, c.save - c.spend)) checklist(c);
  if (s.horizonMonths > 12) prepare(c);
  if (s.services > 0) jobs(c);
  // Advisors in rank order; the Kid follows only some of the time.
  for (const card of v.advisors) {
    if (c.left <= 0) break;
    if (rng() < s.advisorFollow) followAdvisor(c, card);
  }
  zoneByMeters(c);
  if (s.services > 0) {
    const order: Parameters<typeof service>[1][] = ['primary', 'park', 'health', 'police', 'fire', 'fun', 'culture', 'secondary', 'transit'];
    // Two services a session for a daily mayor; a weekly one does a week's worth while here.
    const most = Math.max(1, Math.round(2 * s.services)) * (s.horizonMonths > 12 ? 4 : 1);
    let placed = 0;
    for (let pass = 0; pass < (s.horizonMonths > 12 ? 2 : 1); pass++)
      for (const what of order) {
        if (c.left <= 0 || placed >= most) break;
        if (service(c, what)) placed++;
      }
  }
  if (s.tourism && v.town.tier >= 1) attraction(c);
  countyMoves(c);
  return finish(c);
}

function finish(c: Ctx): Command[] {
  if (c.s.undo > 0 && c.lastPlan && c.rng() < c.s.undo) c.cmds.push({ type: 'undo', moveId: id(c, 'undo'), planId: c.lastPlan });
  return c.cmds;
}

/** Free lots under which a child's streets look full (the Kid opens new land then). */
const KID_FULL_LOTS = 20;

/** The Kid (§11.2): three actions a day, an advisor card 60% of the time, otherwise something random but legal. */
function kidPolicy(v: BotView, rng: BotRng, s: Style): Command[] {
  const c = newCtx(v, rng, s, 3);
  // New land glows on the map once the town may open it (§3.3's parcel rights). A child whose streets are
  // full taps it half the time; one with room to spare leaves it be.
  if (!s.noParcels && c.t.parcelRights > 0 && zoneCounts(c.m).freeLots < KID_FULL_LOTS && rng() < 0.5) {
    const q = bestParcel(c.t, c.t.parcels);
    if (q !== null) build(c, [{ op: 'parcel', p: q }], c.p.build.surveyFee * Math.max(1, c.t.tier), 'parcel');
  }
  // A child taps the card on top (the advisors are ranked, §9.7); one that does nothing falls through to the next.
  let card = 0;
  let bubble = 0;
  while (c.left > 0) {
    const before = c.left;
    if (rng() < s.advisorFollow) while (card < v.advisors.length && !followAdvisor(c, v.advisors[card++]));
    // Otherwise the most eye-catching thing on the map is a wants bubble ("Homes!"), and a child taps it
    // half the time (§5.15: each bubble drops a ghost plan); the rest is poking at the Build menu.
    if (c.left === before && rng() < 0.5) while (bubble < v.wants.length && !tapWant(c, v.wants[bubble++]));
    if (c.left === before) randomAction(c);
    if (c.left === before) c.left--; // nothing legal: the action is spent anyway
  }
  return finish(c);
}

/** The work zone whose meter stands tallest (Industry, Shops, then Farms while they may still be zoned). */
function kidJobZone(c: Ctx): number {
  let z = c.t.meters[5] > c.t.meters[3] ? Z_INDUSTRY : Z_SHOPS;
  if (c.t.tier <= ZONE_DEFS[Z_FARMS].zoneUntil && c.t.meters[7] > Math.max(c.t.meters[5], c.t.meters[3])) z = Z_FARMS;
  return z;
}

/** A wants bubble's ghost plan (§5.15), as a child would accept it. */
function tapWant(c: Ctx, key: string): boolean {
  const before = c.cmds.length;
  const day = 2; // a child's plan covers the day until the next visit
  switch (key) {
    case 'homes':
    case 'talk.homes':
      if (!c.holdHomes) zone(c, Z_HOMES, 8 * day);
      break;
    case 'shops':
      zone(c, Z_SHOPS, 4 * day);
      break;
    case 'factories':
      zone(c, Z_INDUSTRY, 4 * day);
      break;
    case 'offices':
      zone(c, Z_OFFICES, 4);
      break;
    case 'hotels':
      zone(c, Z_LEISURE, 4);
      break;
    case 'talk.jobs':
      zone(c, kidJobZone(c), 6 * day);
      break;
    case 'power':
    case 'water':
      utilities(c, true);
      break;
    case 'talk.schools':
      service(c, 'primary', 1.3);
      break;
    case 'talk.health':
      service(c, 'health', 1.3);
      break;
    case 'talk.safety':
      service(c, 'police', 1.3);
      break;
    case 'talk.fun':
      service(c, 'fun', 1.3) || service(c, 'park', 1.3);
      break;
    case 'talk.nature':
      service(c, 'park', 1.3);
      break;
    case 'talk.culture':
      service(c, 'culture');
      break;
    default:
      break;
  }
  return c.cmds.length > before;
}

/** Something random but legal, the way a child pokes at the Build menu (parks most of all). */
function randomAction(c: Ctx): void {
  const r = c.rng();
  // A child taps near the middle of the screen, not at the best lot.
  const wobble = (i: number) => c.rng() * 10 - Math.abs((i % MAP) - 32) * 0.2;
  if (r < 0.35) {
    const bid = c.t.tier >= 1 && c.rng() < 0.5 ? 'playground' : c.rng() < 0.5 ? 'villageGreen' : 'pocketPark';
    place(c, bid, { kind: 'central' });
  } else if (r < 0.6) zone(c, Z_HOMES, 6 + Math.floor(c.rng() * 7), wobble); // a finger dragged across a street or two
  else if (r < 0.72) zone(c, Z_SHOPS, 2 + Math.floor(c.rng() * 3), wobble);
  else if (r < 0.8) zone(c, Z_INDUSTRY, 2 + Math.floor(c.rng() * 3), wobble);
  else if (r < 0.84) zone(c, Z_FARMS, 2, wobble);
  else {
    // The Build menu's people pages: a doctor's, a constable, the fire volunteers or a school, somewhere with homes.
    const what = KID_SERVICES[Math.floor(c.rng() * KID_SERVICES.length)];
    const bid = c.t.tier >= 2 ? what[1] : what[0];
    place(c, bid, { kind: 'cover', cover: what[2] });
  }
}

/** What a child finds on the Build menu's people pages: [before Town, from Town, the cover it gives]. */
const KID_SERVICES: readonly [string, string, CoverageKind][] = [
  ['surgery', 'surgery', 'health'],
  ['constablePost', 'constablePost', 'police'],
  ['fireVolunteers', 'fireVolunteers', 'fire'],
  ['schoolHouse', 'primarySchool', 'school'],
];

const ALL = [1, 1, 1, 1, 1, 1];

const base: Style = {
  homesTax: 800,
  taxBand: [500, 1200],
  // One month of spending in hand: the rating's A band (§5.13), and no more, so the surplus builds the town.
  keepMonths: 1,
  services: 1,
  zoneMix: ALL,
  meterAt: 15,
  power: 'cheap',
  borrow: false,
  tourism: false,
  advisorFollow: 1,
  undo: 0,
  parks: 1,
  spamHomes: false,
  funding: 1,
  undercut: 0,
  county: 'none',
  budgetGuard: true,
  borrowForChecklist: true,
  horizonMonths: 4,
};

export const STYLES: Record<BotId, Style> = {
  balanced: base,
  tourist: { ...base, zoneMix: [1, 1.2, 2, 0.25, 0.8, 0.6], tourism: true, power: 'clean', parks: 1.3 },
  industrial: { ...base, zoneMix: [1, 0.8, 0.3, 2.2, 0.6, 1.2], power: 'dirty', services: 0.7, parks: 0.7 },
  suburb: { ...base, zoneMix: [1.6, 0.6, 0.4, 0.3, 0.3, 0.6], services: 1.2, parks: 1.4 },
  greedy: { ...base, homesTax: 1500, taxBand: [1400, 2000], services: 0, funding: 0, keepMonths: 3, borrowForChecklist: false, salesTax: 1000 },
  debt: { ...base, homesTax: 600, taxBand: [400, 800], borrow: true, services: 1.6, tourism: true, keepMonths: 0.25, budgetGuard: false },
  poacher: { ...base, undercut: 100, taxBand: [300, 1200], county: 'poach' },
  hermit: base,
  cooperator: { ...base, county: 'cooperate' },
  kid: { ...base, advisorFollow: 0.6, undo: 0.3, parks: 1.6, keepMonths: 0.5 },
  // A week between sessions: zone a week's worth of homes when it plays.
  // Two months in hand: nobody is there to steer the books between Sundays.
  weekly: { ...base, horizonMonths: 84, keepMonths: 2 },
  absent: base,
  spammer: { ...base, spamHomes: true, services: 0 },
};

const DAILY: SessionModel = { hours: [7.5, 16.5, 20], actions: 8 };

const SESSIONS: Record<BotId, SessionModel> = {
  balanced: DAILY,
  tourist: DAILY,
  industrial: DAILY,
  suburb: DAILY,
  greedy: DAILY,
  debt: DAILY,
  poacher: DAILY,
  hermit: DAILY,
  cooperator: DAILY,
  kid: { hours: [16.5], actions: 3, perDay: 3 },
  weekly: { hours: [10, 15, 19.5], actions: 24, sundaysOnly: true },
  absent: { hours: [], actions: 0 },
  spammer: DAILY,
};

/** Bot `id`'s policy played with `style` (the registry's own style, or a Lab override such as a fixed tax). */
export function stylePolicy(id: BotId, style: Style): Policy {
  if (id === 'absent') return () => [];
  if (id === 'kid') return (v, rng) => kidPolicy(v, rng, style);
  const actions = SESSIONS[id].actions;
  return (v, rng) => playSession(v, rng, style, actions);
}

function def(id: BotId, label: string, profile: 'kid' | 'adult' = 'adult', sprintPlay = true): BotDef {
  const style = STYLES[id];
  return { id, label, profile, sessions: SESSIONS[id], sprintPlay, style, policy: stylePolicy(id, style) };
}

/** The bot registry (§11.2 plus the Spammer of §5.22). */
export const BOTS: Record<BotId, BotDef> = {
  balanced: def('balanced', 'Balanced'),
  tourist: def('tourist', 'Tourist'),
  industrial: def('industrial', 'Industrial'),
  suburb: def('suburb', 'Suburb'),
  greedy: def('greedy', 'Greedy Taxer'),
  debt: def('debt', 'Debt Spender'),
  poacher: def('poacher', 'Poacher'),
  hermit: def('hermit', 'Hermit'),
  cooperator: def('cooperator', 'Cooperator'),
  // The Kid taps the founding evening's bubbles too (§1.5: "People want a shop!" at tap 3), within its three actions.
  kid: def('kid', 'Kid', 'kid'),
  weekly: def('weekly', 'Weekly'),
  absent: def('absent', 'Absent', 'kid', false),
  spammer: def('spammer', 'Spammer'),
};

/** Resolves a bot name or alias. */
export function botById(name: string): BotDef {
  const key = (BOT_ALIASES[name] ?? name) as BotId;
  const b = BOTS[key];
  if (!b) throw new Error(`unknown bot ${name}`);
  return b;
}

