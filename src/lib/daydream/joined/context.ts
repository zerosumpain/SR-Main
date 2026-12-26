// src/lib/daydream/joined/context.ts
//
// Which parts of his life a thing belongs to, and what it is about. PURE.
//
// John, 2026-12-26: a home insurance renewal was set beside two papers from work
// because all three said the same large sum. "Make sure context is captured as a
// category; artefacts can have more than one context." So every trace carries a
// SET of contexts. They never forbid a pair: work and home do meet, in the diary
// above all. They say how much a weak link between two things is worth.
//
// A model labels each thing once (`labels.server.ts`). Until it has, the rules
// here stand in, and a thing they know nothing about has no context rather than
// a guessed one.

import { normaliseName } from '$lib/intel-client/names';
import type { Category } from '$lib/home/presence/patterns';
import type { Trace } from './traces';

export const CONTEXTS = ['work', 'career', 'projects', 'school', 'family', 'home', 'pets', 'vehicle', 'money', 'official', 'accounts', 'health', 'sport', 'travel', 'leisure', 'shopping', 'community'] as const;
export type Context = (typeof CONTEXTS)[number];
export const CONTEXT_LABEL: Record<Context, string> = {
  work: 'Work', career: 'Job hunting', projects: 'Own projects', school: 'School', family: 'Family', home: 'The house', pets: 'Pets', vehicle: 'Car and bike', money: 'Money',
  official: 'Official', accounts: 'Accounts', health: 'Health', sport: 'Sport', travel: 'Travel', leisure: 'Days out', shopping: 'Shopping', community: 'Church and community',
};
/** What each means, for the model that labels. */
export const CONTEXT_MEANS: Record<Context, string> = {
  work: 'his job in government: the department, its programmes, colleagues, conferences he attends for it', career: 'job alerts, CVs, recruiters, LinkedIn', projects: 'software and gadgets he builds or runs himself: his website, servers, GitHub',
  school: 'a school, its trips, exams, clubs and letters', family: 'his children, partner, parents and what they do together', home: 'the building he lives in: insurance, energy, repairs, furniture, what is kept there',
  pets: 'the dogs, their vet and insurance', vehicle: 'a car or a bicycle: tax, MOT, insurance, repairs, buying one', money: 'a price, bill, premium, pension, bank or tax matter', official: 'councils, licences, passports, government letters to him as a citizen',
  accounts: 'sign-ins, security alerts, online subscriptions', health: 'medical care and medicines', sport: 'exercise, clubs, matches', travel: 'journeys, flights, trains, places to stay', leisure: 'days out, shows, games, eating out',
  shopping: 'something bought or being delivered', community: 'church, charity, neighbours, local groups',
};
export const isContext = (v: unknown): v is Context => typeof v === 'string' && (CONTEXTS as readonly string[]).includes(v);

/** Booked: he has to be there. Idea: a price watched, an offer, something nobody has agreed to. */
export const STANDINGS = ['booked', 'away', 'idea', 'record'] as const;
export type Standing = (typeof STANDINGS)[number];

export interface Label {
  contexts: Context[];
  /** `<kind>:<name>`, lower case: "home:house", "pet:rex". */
  subjects: string[];
  /** Household first names, lower case. */
  who: string[];
  /** A town, never an address. */
  town: string | null;
  standing: Standing | null;
}

export const SUBJECT_KINDS = ['home', 'vehicle', 'pet', 'person', 'trip', 'event', 'job', 'school', 'account', 'policy', 'thing', 'project'] as const;

// ── Before a model has labelled it ──────────────────────────────────────────

/** What the mail reader's category says. "work" is not here: most of it is GitHub writing to him about his own site. */
const BY_CATEGORY: Partial<Record<string, Context[]>> = {
  bill: ['money'], receipt: ['shopping'], renewal: ['money'], subscription: ['money', 'accounts'], delivery: ['shopping'], statement: ['money'], school: ['school', 'family'], travel: ['travel'], security: ['accounts'],
};
const WORDS: Array<[Context, RegExp]> = [
  ['work', /\b(dfe|department for education|education\.gov\.uk|ibca|infected blood compensation|civil service(?! job)|white ?paper|leadership team|digital and infrastructure|bett)\b/i],
  ['career', /\b(job alerts?|vacanc\w+|recruit\w*|curriculum vitae|\bcv\b|linkedin|projentum|we are hiring)\b/i],
  ['projects', /\b(github|pull request|\bci\b|docker|vps|sr-[a-z]+|flipper zero|raspberry pi|homelab|testflight|daydream|jkai)\b/i],
  ['school', /\b(school|college|year ?\d{1,2}|y\d{1,2}|mock exam\w*|gcse|parents.? evening|inset|term dates|homework)\b/i],
  ['family', /\b(mum|dad|son|daughter|children|kids|grandparents?|birthday|family)\b/i],
  ['home', /\b(buildings (?:and|&) contents|contents (?:and|&) buildings|home insurance|house|boiler|bathroom|kitchen|plumb\w+|electricity|gas|council tax|mortgage|furniture|household)\b/i],
  ['pets', /\b(pet|dogs?|puppy|vet|veterinary)\b/i],
  ['vehicle', /\b(vehicle|car insurance|mot|dvla|tyres?|bike|bicycle|mtb|motor)\b/i],
  ['money', /\b(insurance|premium|invoice|direct debit|pension|bank|tax|mortgage|refund|loan)\b/i],
  ['official', /\b(hmrc|dvla|council|passport|driving licen[cs]e|visa|electoral|gov\.uk)\b/i],
  ['health', /\b(gp|hospital|dentist|dental|prescription|clinic|medical|pharmacy|optician|appointment with dr)\b/i],
  ['sport', /\b(football|rugby|gym|swim\w*|running|cycling|ski(?:ing)?|match|fixture|pe)\b/i],
  ['travel', /\b(flights?|airline|airport|train|rail|e-?tickets?|hotel|airbnb|itinerary|boarding|holiday|trip|cabin|passport|visa)\b/i],
  ['leisure', /\b(theatre|cinema|concert|tickets? for|restaurant|museum|festival|theme park|globe)\b/i],
  ['community', /\b(church|parish|mass|carol|confirmation programme|charity|volunteer\w*|scouts?)\b/i],
];
const BY_STREAM: Partial<Record<Trace['stream'], Context[]>> = { trip: ['travel'], activity: ['sport'] };

/** What the words, the category and the stream say. Empty is an answer: nobody knows yet. */
export function guessContexts(t: Pick<Trace, 'stream' | 'title' | 'text' | 'names'>, category: string | null = null): Context[] {
  const out = new Set<Context>([...(BY_STREAM[t.stream] ?? []), ...(BY_CATEGORY[category ?? ''] ?? [])]);
  // Every chat is "with jkai", which is not what it is about.
  const says = `${t.title}\n${t.names.join(' ')}\n${t.text.replace(/chat with jkai:/, '')}`;
  for (const [c, re] of WORDS) if (re.test(says)) out.add(c);
  // A vacancy at a department is not his job there.
  if (out.has('career')) out.delete('work');
  return CONTEXTS.filter((c) => out.has(c));
}

/** A fare being watched is not a flight. */
const WATCHED = /\b(tracked (?:route|flight)|price (?:alert|drop|watch)|flights? from [£€$]|is now [£€$]|fare alert|deals?|sale|% off)\b/i;
/** Days that are like this, and not somewhere he has to be: they fall on everything. */
const BACKDROP = /\b(school hols?|half[- ]term|holidays?$|inset|off work|bank holiday|term (?:starts|ends)|bin(?:s| day)|birthday)\b/i;
const AWAY = /\b(trip|conference|weekend away|cabin|hotel|ski(?:ing)?|camp|residential|city break|cruise|holiday in|ski holiday)\b/i;
export function guessStanding(t: Pick<Trace, 'stream' | 'title' | 'fixed' | 'span'>): Standing | null {
  if (t.stream === 'trip') return 'away';
  if (WATCHED.test(t.title)) return 'idea';
  if (t.span && AWAY.test(t.title)) return 'away';
  if (t.span && BACKDROP.test(t.title)) return 'record';
  return t.fixed ? 'booked' : null;
}

// ── Places ──────────────────────────────────────────────────────────────────

/** What being at a kind of place says about the time spent there (`home/presence/patterns.ts` has the kinds). */
const BY_PLACE: Partial<Record<Category, Context[]>> = {
  home: ['home', 'family'], family: ['family'], homes: ['family'], school: ['school', 'family'], work: ['work'], shops: ['shopping'], food: ['leisure'], outdoors: ['leisure'], daysout: ['leisure', 'family'],
  leisure: ['leisure'], sport: ['sport'], health: ['health'], services: [], community: ['community'], stay: ['travel'], transport: ['travel'], far: ['travel'],
};
export const contextsOfPlace = (c: Category): Context[] => BY_PLACE[c] ?? [];

// ── Two things ──────────────────────────────────────────────────────────────

export type Kinship = 'shared' | 'unknown' | 'apart';
/** Common to nearly everything, so sharing it says little by itself. */
const THIN: ReadonlySet<Context> = new Set(['money', 'accounts', 'shopping']);

export function kinship(a: readonly Context[] | undefined, b: readonly Context[] | undefined): Kinship {
  if (!a?.length || !b?.length) return 'unknown';
  const both = a.filter((c) => b.includes(c));
  if (both.some((c) => !THIN.has(c))) return 'shared';
  return both.length ? 'unknown' : 'apart';
}

export const contextsInWords = (cs: readonly Context[] | undefined): string => (cs ?? []).map((c) => CONTEXT_LABEL[c].toLowerCase()).join(', ');

// ── Reading a label back ────────────────────────────────────────────────────

const strings = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : []);

/** The model's word on one thing, or null when there is nothing in it. Anything outside the lists is dropped. */
export function readLabel(raw: unknown, household: readonly string[]): Label | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const contexts = CONTEXTS.filter((c) => strings(o.contexts, 8).includes(c)).slice(0, 5);
  const subjects = [...new Set(strings(o.about, 6).flatMap((s) => {
    const [kind, ...rest] = s.split(':');
    const name = normaliseName(rest.join(':')).slice(0, 60);
    const k = kind.trim().toLowerCase();
    // He is in all of it, so he is not what any of it is about.
    return name.length > 2 && (SUBJECT_KINDS as readonly string[]).includes(k) && !/^(john|john kelly|me|owner)$/.test(name) ? [`${k}:${name}`] : [];
  }))].slice(0, 4);
  const who = [...new Set(strings(o.who, 6).map((w) => w.trim().toLowerCase()))].filter((w) => household.includes(w));
  const town = typeof o.town === 'string' && /^[\p{L}][\p{L} .'’-]{2,40}$/u.test(o.town.trim()) ? o.town.trim() : null;
  const standing = STANDINGS.find((s) => s === o.standing) ?? null;
  return contexts.length || subjects.length ? { contexts, subjects, who, town, standing } : null;
}

/** The label on the thing; what code can see stands in for what the label lacks. */
export function withLabel(t: Trace, label: Label | null, household: readonly string[], owner: string): Trace {
  // The phones say whose it was and the place says what it was: there is nothing for a model to add.
  if (t.stream === 'family') return { ...t, labelled: true, subjects: [] };
  const guessed = t.contexts ?? guessContexts(t);
  const named = household.filter((n) => new RegExp(`\\b${n}\\b`, 'i').test(t.title));
  const who = label?.who.length ? label.who : named.length ? named : t.stream === 'trip' || /\bdad\b/i.test(t.title) ? [owner] : [];
  const standing = label?.standing ?? guessStanding(t);
  return {
    ...t, contexts: !label?.contexts.length ? guessed : t.arrived ? [...new Set([...label.contexts, ...guessed])] : label.contexts, ...(label ? { labelled: true as const } : {}), subjects: label?.subjects ?? [], who,
    ...(label?.town ? { town: label.town } : {}), ...(standing ? { standing } : {}),
  };
}
