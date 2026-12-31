// "Find a spot": the plan a sensible mayor would lay down for one thing, as
// ghosts the player can look at, change or build (spec §9.7: an advisor's
// button drops a ghost plan). The choosing is the Lab bots' planner
// (engine/bots suggestPlan), run on the town as this page predicts it, so a
// suggestion is always the engine's own idea of a legal spot; the preview
// then prices it the way the server will.

import { NEED_ITEMS, checklistOf, paramsFor, population, suggestPlan, type BotView, type Op } from './engine';
import type { Derived } from './layers';
import type { Source } from './controller';

/** The asks the app may send: `next`, or a kind and a short name. */
const ASK = /^(next|(zone|build|check|want):[A-Za-z0-9.]{1,32})$/;

export const cleanAsk = (v: unknown): string | null => (typeof v === 'string' && ASK.test(v) ? v : null);

const WANT_ASKS: Record<string, string> = {
  homes: 'zone:homes', shops: 'zone:shops', factories: 'zone:industry', offices: 'zone:offices', hotels: 'zone:leisure', power: 'build:power', water: 'build:water',
  'talk.jobs': 'check:jobs90', 'talk.homes': 'zone:homes', 'talk.schools': 'build:school', 'talk.health': 'build:health', 'talk.safety': 'build:police',
  'talk.fun': 'build:park', 'talk.nature': 'build:park', 'talk.culture': 'build:culture', 'talk.buzz': 'build:attraction', 'talk.traffic': 'build:avenue', 'talk.around': 'build:transit',
};
/** What meets each item of the needs ladder (NEED_ITEMS), where one thing does. */
const NEED_ASKS: Record<string, string> = {
  water: 'build:water', power: 'build:power', shop: 'zone:shops', green: 'build:park', surgery: 'build:health', primary: 'build:school', busStop: 'build:transit',
  secondary: 'build:secondarySchool', police: 'build:police', highStreet: 'zone:shops', leisureVenue: 'build:cinema', library: 'build:library', cultureVenue: 'build:museum',
  cleanAir: 'build:park', safeStreets: 'build:police', park: 'build:park', topJobs: 'zone:offices', restaurants: 'zone:leisure',
};

/** A wants bubble's ask, or null when no one building answers it (lower taxes, say). */
export function askOfWant(key: string, derived: Derived | null): string | null {
  if (!key.startsWith('needs.')) return WANT_ASKS[key] ?? null;
  const row = derived?.needs.find((r) => r.tier === Number(key.slice(6)));
  const missing = [...(row?.items ?? [])].filter((it) => it.met < 0.5).sort((a, c) => NEED_ITEMS.findIndex((n) => n.id === a.key) - NEED_ITEMS.findIndex((n) => n.id === c.key));
  for (const it of missing) if (NEED_ASKS[it.key]) return NEED_ASKS[it.key];
  return null;
}

export function suggest(s: Source, ask: string): Op[] {
  const real = ask.startsWith('want:') ? askOfWant(ask.slice(5), s.derived) : ask;
  if (!real) return [];
  const params = paramsFor(s.ctx.paramsVersion);
  const view: BotView = {
    seat: s.town.seat,
    townIndex: s.ctx.townIndex,
    town: s.town,
    snapshot: s.snapshot,
    params,
    now: s.at,
    dayIndex: s.ctx.dayIndex,
    countyWeek: false,
    untilRegionalDay: s.msToRegionalDay,
    profile: s.ctx.profile,
    pop: population(s.town),
    wants: s.derived?.wants.map((w) => w.key) ?? [],
    advisors: s.derived?.advisors.map((a) => a.key) ?? [],
    checklist: checklistOf(s.town),
    others: [],
    env: { params, snapshot: s.snapshot, rivalry: s.ctx.rivalry, mishaps: s.ctx.mishaps, dayIndex: s.ctx.dayIndex },
  };
  return suggestPlan(view, real).slice(0, params.build.maxOps);
}
