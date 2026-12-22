// src/lib/home/presence/chat-tools.ts
//
// jkai's places tools (workflow knit 2026-11-11, slices 3 and 4): the saved
// places behind /home/people/places.
//
//   places_list    the named places, and the unnamed ones John himself stopped at
//   place_visits   when John was at one place
//   place_name     name a place and say what kind it is            (light confirm)
//   place_merge    fold several places into one                    (destructive)
//   travel_time    how long a journey takes, between places or addresses
//
// THE RULE: John's own places and visits only, and never a coordinate or an
// address. A place row carries its centre, radius and a looked-up address;
// none is picked. Its visit count and last-seen time are counted over the
// whole family's trail ("School, last seen 15:12" is a child's whereabouts),
// so neither is returned, and a looked-up guess is given only when it is a
// venue's name, never a street. Visits are segmented from EVERYONE's trail, so they are
// filtered to the owner's household subjects before anything is returned, and
// an unnamed stop that only somebody else made is not listed at all: it would
// say where they had been.
//
// A merge moves the folded-in places' trail rows and notes onto the target and
// there is no unmerge, so it is destructive: confirmed every time, and refused
// on an unattended call. Nothing is deleted (movement history never is).
//
// Owner-only, not member-safe. Registered from here (src/hooks.server.ts
// imports this module at boot).

import { register } from '$lib/tools/registry-internal';
import { refuseUnlessOwner } from '$lib/tools/tools/owner-only';
import { DEFAULT_SUBJECT } from './types';
import { listMembers } from './members';
import { ownerSubjects } from './location-hold.server';
import { loadScorecard } from './forecast-eval.server';
import {
  PLACE_KINDS,
  PLACE_LABEL_MAX,
  confirmPlace,
  getVisitsByPlace,
  isPlaceKind,
  listNamingQueue,
  listPanelPlaces,
  mergePlaces,
  namePlace,
} from './places';

const PAGE = '/home/people/places';
/** How many unnamed stops are checked for one of the owner's own visits. */
const QUEUE_CHECKED = 15;
const PLACE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const NAMEABLE_KINDS = PLACE_KINDS.filter((k) => k !== 'unknown');

const int = (raw: unknown, min: number, max: number, fallback: number) =>
  typeof raw === 'number' && Number.isFinite(raw) ? Math.max(min, Math.min(max, Math.trunc(raw))) : fallback;
const idOf = (raw: unknown): string | null => (typeof raw === 'string' && PLACE_ID.test(raw.trim()) ? raw.trim() : null);
const failed = (name: string, err: unknown) => ({ success: false as const, error: `${name} failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) });

/**
 * The looked-up guess for an unnamed stop, only when the geocoder matched a
 * VENUE ("a cafe's name"). At any other precision the label is the nearest
 * street or house (`geocode.ts`), which is an address, and is not given.
 */
const venueGuess = (p: { suggestedLabel?: string | null; suggestedPrecision?: string | null }): string | null =>
  p.suggestedPrecision === 'venue' ? p.suggestedLabel ?? null : null;

/** The owner's trail subjects: his household rows, else the default subject. */
async function mySubjects(): Promise<Set<string>> {
  const mine = ownerSubjects(await listMembers().catch(() => []));
  return new Set(mine.length ? mine : [DEFAULT_SUBJECT]);
}

type OwnVisit = { date: string; day: string; time: string; minutes: number; startedAt: string };

/**
 * Several places' visits by the owner alone, newest first, with no subject on
 * them, in one read of the trail. The subject filter goes INTO the read, ahead
 * of the cap: at a place the whole family uses, the newest visits are mostly
 * somebody else's, and capping first lost the owner's own. The filter here is
 * the belt to that brace: a visit that is not the owner's never leaves.
 */
async function myVisitsAt(placeIds: string[], limit: number, subjects: Set<string>): Promise<Map<string, OwnVisit[]>> {
  const out = new Map<string, OwnVisit[]>();
  if (!placeIds.length || !subjects.size) return out;
  for (const [placeId, visits] of await getVisitsByPlace(placeIds, limit, [...subjects])) {
    const mine = visits
      .filter((v) => subjects.has(v.subject))
      .slice(0, limit)
      .map((v) => ({ date: v.dateLabel, day: v.dayName, time: v.timeLabel, minutes: v.dwellMins, startedAt: v.startedAt }));
    if (mine.length) out.set(placeId, mine);
  }
  return out;
}

register({
  name: 'places_list',
  description:
    "John's saved places (/home/people/places): each named place with its kind, and the unnamed stops John himself made that are waiting for a name, with the looked-up guess when it is a venue's name. Names only: never a coordinate or an address, and nothing about who else goes there or when. Read one place's visits with place_visits; name one with place_name. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      unnamed: { type: 'boolean', description: 'Include the unnamed stops waiting for a name. Default true.' },
      limit: { type: 'number', minimum: 1, maximum: 60, description: 'Most named places. Default 30.' },
    },
    required: [],
  },
  category: 'Places',
  toolset: 'places',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('places_list', ctx);
    if (refused) return refused;
    try {
      const all = await listPanelPlaces();
      const named = all
        .filter((p) => p.label)
        .slice(0, int(args.limit, 1, 60, 30))
        .map((p) => ({ id: p.id, name: p.label, kind: p.kind, home: p.isHome, alerts: p.alerts }));
      const waiting: Array<Record<string, unknown>> = [];
      if (args.unnamed !== false) {
        const queue = (await listNamingQueue(QUEUE_CHECKED)).slice(0, QUEUE_CHECKED);
        const last = await myVisitsAt(queue.map((p) => p.id), 1, await mySubjects());
        for (const p of queue) {
          const visit = last.get(p.id)?.[0];
          if (!visit) continue;
          waiting.push({ id: p.id, guess: venueGuess(p), guessKind: p.suggestedKind ?? null, lastVisit: `${visit.day} ${visit.date}, ${visit.time}` });
        }
      }
      return { success: true, data: { named, unnamed: waiting, url: PAGE } };
    } catch (err) {
      return failed('places_list', err);
    }
  },
});

register({
  name: 'place_visits',
  description:
    "When John was at one of his places (by its id from places_list): each of his own visits with the date, the weekday, the time he arrived and how long he stayed. His visits only, never anybody else's. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      placeId: { type: 'string', description: 'The place id, from places_list.' },
      limit: { type: 'number', minimum: 1, maximum: 30, description: 'Most visits, newest first. Default 12.' },
    },
    required: ['placeId'],
  },
  category: 'Places',
  toolset: 'places',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('place_visits', ctx);
    if (refused) return refused;
    const placeId = idOf(args.placeId);
    if (!placeId) return { success: false, error: 'placeId is required: the place id from places_list.' };
    try {
      const visits = (await myVisitsAt([placeId], int(args.limit, 1, 30, 12), await mySubjects())).get(placeId) ?? [];
      return { success: true, data: { placeId, count: visits.length, visits, message: visits.length ? undefined : 'No visit of yours is recorded at this place.' } };
    } catch (err) {
      return failed('place_visits', err);
    }
  },
});

register({
  name: 'place_name',
  description:
    `Name one of John's places and say what kind it is (${NAMEABLE_KINDS.join(', ')}), as the places page does: the name goes on the place and into what jkai remembers about it. Use the place id from places_list. Naming again replaces the name.`,
  parameters: {
    type: 'object',
    properties: {
      placeId: { type: 'string', description: 'The place id, from places_list.' },
      name: { type: 'string', description: `The name, up to ${PLACE_LABEL_MAX} characters.` },
      kind: { type: 'string', enum: [...NAMEABLE_KINDS], description: 'What kind of place it is.' },
    },
    required: ['placeId', 'name', 'kind'],
  },
  category: 'Places',
  toolset: 'places',
  effect: 'mutate',
  confirm: 'light',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('place_name', ctx);
    if (refused) return refused;
    const placeId = idOf(args.placeId);
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    const kind = args.kind;
    if (!placeId) return { success: false, error: 'placeId is required: the place id from places_list.' };
    if (!name || name.length > PLACE_LABEL_MAX) return { success: false, error: `name must be 1 to ${PLACE_LABEL_MAX} characters.` };
    if (!isPlaceKind(kind) || kind === 'unknown') return { success: false, error: `kind must be one of: ${NAMEABLE_KINDS.join(', ')}.` };
    try {
      const saved = await namePlace(placeId, name, kind);
      if (!saved) return { success: false, error: 'No such place.' };
      // The name is on the place; jkai's memory of it follows, and a failure
      // there never loses the name (the page does the same).
      const remembered = await confirmPlace(placeId, name, kind).then(() => true).catch(() => false);
      return { success: true, data: { placeId, name, kind, remembered, url: PAGE } };
    } catch (err) {
      return failed('place_name', err);
    }
  },
});

register({
  name: 'place_merge',
  description:
    'Fold several of John\'s places into one (two stops either side of one car park, an unnamed shadow of a named place). The folded-in places stop being places and their visits count for the target. There is NO unmerge: say exactly which places will be folded into which before calling. A named home is never merged away. Name the result with place_name.',
  parameters: {
    type: 'object',
    properties: {
      targetId: { type: 'string', description: 'The place to keep, from places_list.' },
      sourceIds: { type: 'array', items: { type: 'string' }, description: 'The places to fold into it (1 to 8).' },
      geometry: { type: 'string', enum: ['enclose', 'keep'], description: 'enclose: grow the kept place to hold them (default). keep: leave it as drawn.' },
    },
    required: ['targetId', 'sourceIds'],
  },
  category: 'Places',
  toolset: 'places',
  effect: 'destructive',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('place_merge', ctx);
    if (refused) return refused;
    const targetId = idOf(args.targetId);
    const raw = Array.isArray(args.sourceIds) ? args.sourceIds : [];
    const sourceIds = [...new Set(raw.map(idOf).filter((id): id is string => !!id))].filter((id) => id !== targetId);
    if (!targetId) return { success: false, error: 'targetId is required: the place to keep.' };
    if (!sourceIds.length || sourceIds.length !== raw.length || sourceIds.length > 8) {
      return { success: false, error: 'sourceIds must be 1 to 8 different place ids, none of them the target.' };
    }
    const geometry = args.geometry === 'keep' ? 'keep' : 'enclose';
    try {
      const result = await mergePlaces(targetId, sourceIds, geometry);
      // The new centre and radius stay on the page: a merge answers with a count.
      return { success: true, data: { placeId: targetId, merged: result.merged, url: PAGE, message: 'Merged. This cannot be undone.' } };
    } catch (err) {
      return failed('place_merge', err);
    }
  },
});

// How well the "where next" forecast has been doing. Household totals only:
// the per-person rows and the recent overdue outcomes name who went where, so
// neither is returned.
register({
  name: 'forecast_history',
  description:
    'How accurate the household forecast ("usually leaves for X at T", journey times, arrival estimates) has been: the latest scorecard as shares and counts for the whole household, and the nightly headline numbers behind the trend. Totals only: nobody\'s journeys or places are named. Read-only.',
  parameters: {
    type: 'object',
    properties: { nights: { type: 'number', minimum: 1, maximum: 60, description: 'Most nights of history. Default 14.' } },
    required: [],
  },
  category: 'Places',
  toolset: 'places',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('forecast_history', ctx);
    if (refused) return refused;
    const stored = await loadScorecard();
    if (!stored?.latest) return { success: true, data: { scorecard: null, history: [], message: 'The forecast has not been scored yet.', url: '/home/people' } };
    const l = stored.latest;
    return {
      success: true,
      data: {
        scorecard: {
          generatedAt: l.generatedAt,
          from: l.from,
          to: l.to,
          days: l.days,
          next: { predictions: l.next.predictions, hits: l.next.hits, precision: l.next.precision, eligible: l.next.eligible, foreseen: l.next.foreseen, recall: l.next.recall },
          duration: { ...l.duration },
          odds: { ...l.odds },
          eta: { ...l.eta },
          overdue: { fired: l.overdue.fired, late: l.overdue.late, skipped: l.overdue.skipped },
        },
        history: (stored.history ?? []).slice(-int(args.nights, 1, 60, 14)),
        url: '/home/people',
      },
    };
  },
});

register({
  name: 'travel_time',
  description:
    'How long a journey in the UK takes and how far it is, by car or on foot. Each end is "home", one of John\'s saved places by name, or any address, postcode, town or venue. Use for "how long to drive to …" and "when should I leave for …". It does not know about live traffic, so say the time is without traffic. Check matchedTo is the place that was meant. For trains use the rail tools.',
  parameters: {
    type: 'object',
    properties: {
      to: { type: 'string', description: 'Where to: a saved place, address, postcode, town or venue.' },
      from: { type: 'string', description: 'Where from. Default "home".' },
      mode: { type: 'string', enum: ['driving', 'walking'], description: 'Default "driving".' },
    },
    required: ['to'],
  },
  category: 'Places',
  toolset: 'places',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('travel_time', ctx);
    if (refused) return refused;
    const to = typeof args.to === 'string' ? args.to.trim().slice(0, 200) : '';
    if (!to) return { success: false, error: 'to is required' };
    const from = typeof args.from === 'string' && args.from.trim() ? args.from.trim().slice(0, 200) : 'home';
    try {
      const { travelTime } = await import('./agenda.server');
      const { ok, ...rest } = await travelTime({ from, to, mode: args.mode });
      if (!ok) return { success: false, error: (rest as { error: string }).error };
      return { success: true, data: { ...rest, traffic: 'not included', url: PAGE } };
    } catch (err) {
      return failed('travel_time', err);
    }
  },
});
