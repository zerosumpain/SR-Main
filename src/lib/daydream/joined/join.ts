// src/lib/daydream/joined/join.ts
//
// What goes with what, ACROSS streams. PURE: no model, no query.
//
// Two traces are linked by something they share that few others do: a booking
// reference, a company, a sum, an unusual word, or days that fall on each other.
// Rarity does the work. "Barclays" on forty emails and three papers says little;
// a reference on one of each says they are the same thing. Two traces of the SAME
// stream are not a link by what they share: the mail room and the calendar already
// do that. They are when one answers the other (`answers.ts`) or they clash
// (`clash.ts`).
//
// Every link says what kinds of tie it is made of, and a group what it is worth
// following up (`relevanceOf`): a sum that happens to match, between two parts of
// his life that never meet, is kept, and starts at the back.
//
// This finds candidates. Whether one is worth telling him is `worth.ts`.

import { tellingWords } from '../mail-words';
import { normaliseName } from '$lib/intel-client/names';
import { answersIn } from './answers';
import { clashesIn } from './clash';
import { kinship } from './context';
import { graphTies, type Graph } from './graph';
import { NO_TALLY, START, liftOf, pairKey, type Tally, type Tie } from './lift';
import { streamsInWords, type Stream } from './shape';
import type { Trace } from './traces';

/** Streams that are where somebody's phone was. */
const PHONES: ReadonlySet<Stream> = new Set(['place', 'family', 'activity']);

type KeyKind = 'code' | 'name' | 'money' | 'word' | 'subject';
const WEIGHT: Record<KeyKind, number> = { code: 10, subject: 8, name: 6, money: 5, word: 3 };
/** On both sides more often than this, a key is a habit and not a link. */
const COMMON = 3;
/** And this often in all, it is furniture: his own name, his town. */
const FURNITURE = 40;
/** Less than this is a coincidence. One shared word is; one company is not. */
export const LINK_MIN = 5;
export const GROUP_MAX = 5;
/** Two letters-and-digits runs that are not a reference: a date, a size, a year. */
const NOT_A_CODE = /^(\d{1,2}(ST|ND|RD|TH|AM|PM|KM|KG|GB|MB)|20\d\d-.*|H[12]-?\d*|COVID-?19)$/;
const CODE = /\b(?=[A-Z0-9-]*[0-9])(?=[A-Z0-9-]*[A-Z])[A-Z0-9][A-Z0-9-]{4,13}\b/g;
const SMALL_CHANGE = 500;

const between = (a: string, b: string) => Math.abs(Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000));

function keysOf(t: Trace): Map<string, KeyKind> {
  const out = new Map<string, KeyKind>();
  for (const w of tellingWords(`${t.title} ${t.names.join(' ')}`)) out.set(`word:${w}`, 'word');
  for (const s of t.subjects ?? []) if (!WHOLE.test(s)) out.set(`subject:${s}`, 'subject');
  // A limit or a budget is not a sum that went anywhere (`money.ts`).
  for (const a of t.amounts) if (Math.abs(a.minor) >= SMALL_CHANGE && a.role !== 'bound') out.set(`money:${Math.abs(a.minor)} ${a.currency}`, 'money');
  for (const n of t.names) {
    const key = normaliseName(n);
    if (key.length > 3) out.set(`name:${key}`, 'name');
  }
  for (const [c] of `${t.title}\n${t.text}`.matchAll(CODE)) if (!NOT_A_CODE.test(c)) out.set(`code:${c}`, 'code');
  return out;
}

/** Days between them, by whichever of their days are closest; 0 inside a span. */
export function gapDays(a: Trace, b: Trace): number {
  const [x, y] = [[a.day, ...a.dates], [b.day, ...b.dates]];
  const inside = (span: Trace['span'], days: string[]) => !!span && days.some((d) => d >= span.from && d <= span.to);
  if (inside(a.span, y) || inside(b.span, x)) return 0;
  return Math.min(...x.flatMap((p) => y.map((q) => between(p, q))));
}

/** A paper he travels on, and the day it stops being good. */
const TRAVEL_PAPER = /\b(passport|visa|ehic|ghic|travel insurance|driving licen[cs]e|residence permit)\b/i;
const RUNS_OUT = /\b(?:expir\w*|valid (?:until|to)|runs out|ends?)\b[^;\n]{0,30}?(\d{4}-\d{2}-\d{2})/i;
/** Many borders want half a year left on the day he comes home. */
const LEFT_DAYS = 183;

const nearness = (gap: number): number => (gap <= 3 ? 1.5 : gap <= 30 ? 1 : gap <= 120 ? 0.6 : 0.3);

export interface Link {
  a: string;
  b: string;
  strength: number;
  /** In words: "both name Ryanair". */
  why: string[];
  /** What kinds of tie it is made of (`lift.ts`). */
  ties: Tie[];
  /** The one that asks, when the other answers it: it goes first. */
  lead?: string;
}

/** The house, a school or a person is a part of his life, and not one matter: everything about it would be one heap. */
const WHOLE = /^(home|school|person):/;

/** Good enough to stand on: it is not a sum or a word that two unrelated things may well share. */
const stands = (l: Pick<Link, 'ties'>, a: Trace, b: Trace): boolean => relevanceOf([a, b], l.ties) >= LONG_SHOT;
/** Under this, a group is a long shot: it waits for the seat kept for those. */
export const LONG_SHOT = 0.5;
const NEVER_APART: ReadonlySet<Tie> = new Set(['code', 'clash', 'implied', 'answer', 'paper']);
/** From nearly nothing to 1: how likely it is that these belong together, before anybody has read them. */
export function relevanceOf(traces: readonly Trace[], ties: readonly Tie[], record: Tally = NO_TALLY): number {
  if (!ties.length) return 1;
  const [a, b] = traces;
  const kin = kinship(a.contexts, b.contexts);
  const each = ties.map((t) => START[t] * (NEVER_APART.has(t) ? 1 : kin === 'shared' ? 1.1 : kin === 'apart' ? 0.6 : 0.9) * liftOf(record.ties[t], record.all));
  // Each tie after the best adds a little: three weak reasons are better than one.
  const sorted = each.sort((x, y) => y - x);
  const pair = pairKey(a.contexts, b.contexts);
  const met = pair ? Math.sqrt(liftOf(record.pairs[pair], record.all)) : 1;
  return Math.max(0.1, Math.min(1, (sorted[0] + sorted.slice(1).reduce((n, x) => n + x * 0.15, 0)) * met));
}

function say(key: string, a: Trace): string {
  const [kind, value] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'code') return `both carry ${value}`;
  if (kind === 'money') {
    const [minor, currency] = value.split(' ');
    return `both say ${(Number(minor) / 100).toFixed(2)} ${currency}`;
  }
  if (kind === 'subject') return `both are about ${value.slice(value.indexOf(':') + 1)}`;
  if (kind === 'name') return `both name ${a.names.find((n) => normaliseName(n) === value) ?? value}`;
  return `both mention “${value}”`;
}

/** Every link there is, strongest first. */
export function linksIn(traces: readonly Trace[], today: string, graph: Graph | null = null): Link[] {
  const at = new Map<string, Map<Stream, Trace[]>>();
  const kinds = new Map<string, KeyKind>();
  const newest = traces.filter((t) => !t.background).sort((a, b) => b.day.localeCompare(a.day));
  for (const t of newest) {
    for (const [key, kind] of keysOf(t)) {
      kinds.set(key, kind);
      const by = at.get(key) ?? new Map<Stream, Trace[]>();
      by.set(t.stream, [...(by.get(t.stream) ?? []), t]);
      at.set(key, by);
    }
  }
  const links = new Map<string, Link>();
  const add = (x: Trace, y: Trace, strength: number, why: string, tie: Tie, lead?: string) => {
    // His phone and theirs at one place is one outing seen twice, and not two things that go together.
    if ((x.stream === 'family' || y.stream === 'family') && PHONES.has(x.stream) && PHONES.has(y.stream)) return;
    // A habit is here for the diary it may clash with. That it shares a word with an email is nothing, every week.
    if ((x.habit != null || y.habit != null) && tie !== 'clash' && tie !== 'implied' && tie !== 'dates') return;
    const [a, b] = x.ref < y.ref ? [x, y] : [y, x];
    const id = `${a.ref}|${b.ref}`;
    const was = links.get(id) ?? { a: a.ref, b: b.ref, strength: 0, why: [], ties: [] };
    // A second unusual word makes it several, and so does a second sum: one that matches is chance, and two are one matter.
    const ties = tie === 'word' && was.ties.some((t) => t === 'word' || t === 'words') ? was.ties.map((t) => (t === 'word' ? 'words' : t)) : tie === 'money' && was.ties.some((t) => t === 'money' || t === 'sums') ? was.ties.map((t) => (t === 'money' ? 'sums' : t)) : [...was.ties, tie];
    links.set(id, { ...was, strength: was.strength + strength, why: [...was.why, why], ties: [...new Set(ties)], ...(lead ? { lead } : {}) });
  };
  for (const [key, by] of at) {
    if (by.size < 2) continue;
    const kind = kinds.get(key)!;
    const total = [...by.values()].reduce((n, xs) => n + xs.length, 0);
    if (total > FURNITURE) continue;
    const sides = [...by.values()];
    for (let i = 0; i < sides.length; i++) {
      for (let j = i + 1; j < sides.length; j++) {
        const fewest = Math.min(sides[i].length, sides[j].length);
        if (fewest > COMMON) continue;
        const rarity = 1 / (1 + 0.25 * Math.log2(total / 2) + 0.25 * Math.log2(fewest));
        for (const x of sides[i].slice(0, COMMON)) {
          for (const y of sides[j].slice(0, COMMON)) {
            const gap = gapDays(x, y);
            // The same sum months apart is two sums.
            if (kind === 'money' && gap > 45) continue;
            // A name already counts its own words.
            if (kind === 'word' && x.names.some((n) => y.names.some((m) => normaliseName(n) === normaliseName(m) && normaliseName(n).includes(key.slice(5))))) continue;
            // One shared word is a coincidence; one shared word on the days of the trip is the hotel.
            const during = kind === 'word' && gap === 0 && (x.span || y.span) ? 2.5 : nearness(gap);
            // Where a trip goes is a name, though the other only says it in passing.
            const place = kind === 'word' && [x, y].some((t) => t.stream === 'trip' && t.names.some((n) => normaliseName(n) === key.slice(5)));
            add(x, y, WEIGHT[kind] * rarity * during, say(key, x), place ? 'name' : kind);
          }
        }
      }
    }
  }
  // Not one word in common, and still they cannot both happen as they stand.
  for (const c of clashesIn(newest, today)) add(c.a, c.b, c.odds === 'maybe' ? 6 : 9, c.say, c.odds === 'sure' ? 'clash' : c.odds === 'likely' ? 'implied' : 'dates');
  for (const x of answersIn(traces, today)) add(x.asks, x.answers, 9, x.why, 'answer', x.asks.ref);
  if (graph) for (const x of graphTies(newest, graph)) add(x.a, x.b, 7, x.why, 'graph');
  const spans = traces.filter((t) => t.span && t.span.to >= today);
  // A passport and a holiday need not share a word for one to spoil the other.
  for (const paper of traces) {
    if ((paper.stream !== 'file' && paper.stream !== 'email') || !TRAVEL_PAPER.test(paper.title)) continue;
    const ends = RUNS_OUT.exec(paper.text)?.[1];
    if (!ends || ends < today) continue;
    for (const s of spans) if (s.stream === 'trip' && ends < s.span!.to) add(s, paper, 10, `it runs out on ${ends}, before “${s.title}” is over`, 'paper');
      else if (s.stream === 'trip' && between(s.span!.to, ends) <= LEFT_DAYS) add(s, paper, 8, `it runs out on ${ends}, within six months of “${s.title}”`, 'paper');
  }
  return [...links.values()]
    .filter((l) => l.strength >= LINK_MIN)
    .map((l) => ({ ...l, strength: Math.round(l.strength * 10) / 10 }))
    .sort((a, b) => b.strength - a.strength || `${a.a}${a.b}`.localeCompare(`${b.a}${b.b}`));
}

export interface Group {
  /** Its traces' refs in order: the same things joined again are the same group. */
  key: string;
  traces: Trace[];
  strength: number;
  why: string[];
  ties?: Tie[];
  /** 0 to 1 (`relevanceOf`). Absent is 1: put together by hand. */
  relevance?: number;
}

export const groupKey = (refs: readonly string[]): string => [...refs].sort().join('|');

/** Links gathered into things to think about: 2 to 5 traces. `record`: how each kind of tie has done so far. */
export function groupsIn(traces: readonly Trace[], links: readonly Link[], record: Tally = NO_TALLY): Group[] {
  const by = new Map(traces.map((t) => [t.ref, t]));
  const used = new Set<string>();
  const out: Group[] = [];
  const good = new Set(links.filter((l) => stands(l, by.get(l.a)!, by.get(l.b)!)));
  // The good ones choose first, or a coincidence takes a thing its real partner wanted.
  for (const seed of [...good, ...links.filter((l) => !good.has(l))]) {
    if (used.has(seed.a) && used.has(seed.b)) continue;
    const refs = seed.lead === seed.b ? [seed.b, seed.a] : [seed.a, seed.b];
    const why = new Set(seed.why);
    const ties = new Set(seed.ties);
    let strength = seed.strength;
    for (const l of links) {
      if (refs.length >= GROUP_MAX) break;
      // A coincidence does not join a group that has a reason to be one.
      if (good.has(seed) !== good.has(l)) continue;
      // A clash is one thing to say, and an answer is another.
      const clash = (xs: Iterable<Tie>) => [...xs].some((x) => x === 'clash' || x === 'implied');
      if ((ties.has('answer') && clash(l.ties)) || (clash(ties) && l.ties.includes('answer'))) continue;
      const [a, b] = [refs.includes(l.a), refs.includes(l.b)];
      if (a === b) continue;
      const next = a ? l.b : l.a;
      if (used.has(next)) continue;
      // Two of a stream at most, or one busy sender is the whole group.
      // An answer is not a sender being busy.
      if (refs.filter((r) => by.get(r)!.stream === by.get(next)!.stream).length >= (l.ties.includes('answer') ? 4 : 2)) continue;
      refs.push(next);
      l.why.forEach((w) => why.add(w));
      l.ties.forEach((t) => ties.add(t));
      strength += l.strength / 4;
    }
    refs.forEach((r) => used.add(r));
    const things = refs.map((r) => by.get(r)!);
    out.push({ key: groupKey(refs), traces: things, strength: Math.round(strength * 10) / 10, why: [...why].slice(0, 6), ties: [...ties], relevance: Math.round(relevanceOf(things, seed.ties, record) * 100) / 100 });
  }
  return out;
}

/** What a group is, before anything has been said about it: "Email and trip: Lisbon". */
export const groupTitle = (g: Pick<Group, 'traces'>): string => `${streamsInWords(g.traces.map((t) => t.stream))}: ${g.traces[0].title}`.slice(0, 140);

// ── Searching ───────────────────────────────────────────────────────────────

export interface Found {
  trace: Trace;
  score: number;
}

/** Traces that say what he typed, best first. Every word has to be there; a title counts double. */
export function findTraces(traces: readonly Trace[], q: string, limit: number): Found[] {
  const words = normaliseName(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
  if (!words.length) return [];
  const out: Found[] = [];
  for (const trace of traces) {
    const [title, all] = [normaliseName(trace.title), normaliseName(`${trace.title} ${trace.names.join(' ')} ${trace.text}`)];
    if (!words.every((w) => all.includes(w))) continue;
    out.push({ trace, score: words.reduce((n, w) => n + (title.includes(w) ? 2 : 1), 0) });
  }
  return out.sort((a, b) => b.score - a.score || b.trace.day.localeCompare(a.trace.day)).slice(0, limit);
}
