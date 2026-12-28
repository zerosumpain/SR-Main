// src/lib/daydream/joined/traces.ts
//
// One shape for everything daydream can see: an email, a diary entry, a paper in
// Drive, a trip, a chat, a piece of research, an outing, a place he was, a
// recording. PURE. `traces.server.ts` reads them; `join.ts` finds what goes with what.
//
// A trace is facts about a thing, never its body. An email is what Core's reader
// took from it (`source_backlog`), a chat is its title and his own first line.

import { isFailedRun, itemText, money, sourceHref, writtenToHim, type BacklogItem } from '../mail-room';
import { forTheWall, otherParties, type CalendarEntry } from '../mail-words';
import type { Context, Standing } from './context';
import { guessContexts } from './context';
import { roleOf, type Role } from './money';
import type { Stream } from './shape';

export interface Trace {
  /** `<stream>:<id>`. The same thing has the same ref every time it is read. */
  ref: string;
  stream: Stream;
  /** The London day it happened, or begins. */
  day: string;
  /** Every day it points at: a due date, a departure. */
  dates: string[];
  /** It lasts: a trip, a holiday in the diary. */
  span?: { from: string; to: string };
  title: string;
  /** What the model is shown. */
  text: string;
  /** Who and where: companies, people, places. */
  names: string[];
  /** Pence or cents. `role`: what the figure is (`money.ts`). */
  amounts: Array<{ minor: number; currency: string; role?: Role }>;
  href: string | null;
  /** It asks something of him. */
  asks: boolean;
  /** Something moved: a price, a time, a term. */
  changed?: true;
  /** A booking or an appointment, so its date is one he has to be somewhere. */
  fixed?: true;
  /** An email's days to be somewhere, of all the days it names: the day a ticket runs out is not one. */
  there?: string[];
  /** An email a person wrote to him, or that answers him. */
  toHim?: 'reply' | 'direct';
  /** Not for a screen others can see (`forTheWall`). */
  quiet?: true;
  /** To the minute, when it has a time: ISO instants. */
  hours?: { from: string; to: string };
  /** The parts of his life it belongs to (`context.ts`). Empty: nobody knows. */
  contexts?: Context[];
  /** A model has read it, and these are not code's guess. */
  labelled?: true;
  /** What it is about: "home:house", "pet:rex". */
  subjects?: string[];
  /** Whose it is, by first name, lower case. */
  who?: string[];
  town?: string;
  /** Where it is, to about a kilometre. */
  at?: { name: string; lat: number; lon: number };
  standing?: Standing;
  /** Who got there, from the phones: "Alex got to Lakeside on 2026-10-03". */
  arrived?: string;
  /** The mail reader's category. */
  category?: string;
  /** What somebody usually does and has not agreed to: 0 to 1, how likely. It clashes softly, and never with another habit. */
  habit?: number;
  /** Older, and read only as an answer to something new (`answers.ts`). */
  background?: true;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const london = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
/** The London day of an ISO instant; a plain day is already one. */
export const dayOf = (iso: string): string => (DAY.test(iso) ? iso : london(new Date(iso)));
const clean = (s: string | null | undefined, max: number): string => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const uniq = (xs: readonly string[]): string[] => [...new Set(xs.map((x) => clean(x, 80)).filter((x) => x.length > 2))];
const quiet = (category: string | null, words: string): { quiet?: true } => (forTheWall({ category, words }) ? {} : { quiet: true });

/** What code can say of its contexts, until a model has read it. */
const placed = (t: Trace, category: string | null = null): Trace => ({ ...t, contexts: guessContexts(t, category), ...(category ? { category } : {}) });

const FIXED_MAIL = new Set(['appointment', 'travel', 'school']);

export function mailTrace(item: BacklogItem): Trace | null {
  const f = item.facts;
  const toHim = writtenToHim(item);
  if (!f || (item.kind === 'bulk' && !toHim)) return null;
  const title = clean(item.title, 160) || clean(f.summary, 160);
  // A failed run asks nothing of him, and when it finished is not a day in his diary.
  const run = isFailedRun(item);
  return placed({
    ref: `email:${item.id}`, stream: 'email', day: dayOf(item.observedAt),
    dates: run ? [] : [...new Set([...f.dates.map((d) => d.date), ...(item.actionBy ? [item.actionBy] : [])])].sort(),
    title, text: itemText(item), names: uniq(otherParties(f.parties)),
    amounts: f.amounts.map((a) => ({ minor: a.minor, currency: a.currency, role: roleOf(a.label) })),
    href: sourceHref(item), asks: !run && (item.needsAction || f.asks.some((a) => a.waitingOn === 'me')),
    ...(f.change ? { changed: true as const } : {}),
    ...(toHim ? { toHim } : {}),
    ...(!run && FIXED_MAIL.has(item.category ?? '') ? { fixed: true as const, there: f.dates.filter((d) => d.kind === 'event').map((d) => d.date).sort() } : {}),
    ...quiet(item.category, `${title} ${f.summary}`),
  }, item.category);
}

/** `end` is the day AFTER for an all-day entry, as calendars write it. */
export function calendarTrace(e: CalendarEntry): Trace | null {
  const title = clean(e.title, 160);
  if (!title || !e.start) return null;
  const from = dayOf(e.start);
  // The kept copy writes a whole day as midnight to midnight, and read as hours it ran a day too long.
  const allDay = DAY.test(e.start) || (!!e.end && [e.start, e.end].every((x) => /T00:00(:00(\.0+)?)?Z$/.test(x)) && Date.parse(e.end) - Date.parse(e.start) >= 86_400_000);
  const last = e.end ? (allDay ? dayBefore(dayOf(e.end)) : dayOf(e.end)) : from;
  const to = last > from ? last : from;
  const at = allDay ? '' : ` at ${new Date(e.start).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })}`;
  // With no end, an hour is assumed.
  const hours = allDay ? null : { from: new Date(e.start).toISOString(), to: new Date(e.end ?? Date.parse(e.start) + 3_600_000).toISOString() };
  return placed({
    ref: `calendar:${from}:${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`, stream: 'calendar', day: from, dates: to > from ? [from, to] : [from],
    ...(to > from ? { span: { from, to } } : {}),
    title, text: `Family calendar: ${title}, ${from}${to > from ? ` to ${to}` : at}${e.location ? `, at ${clean(e.location, 120)}` : ''}`,
    names: uniq(e.location ? e.location.split(',').slice(0, 2) : []), amounts: [], href: null, asks: false, fixed: true, ...(hours ? { hours } : {}), ...quiet(null, title),
  });
}

const dayBefore = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** One analysed paper, as SR-Drive's `/api/files/facts` sends it. */
export interface FileFacts {
  fileId: string;
  name: string;
  docType: string;
  summary: string;
  dates: Array<{ label: string; date: string }>;
  amounts: Array<{ label: string; value: number; currency: string }>;
  keyFacts: Array<{ label: string; value: string }>;
  action: string | null;
  at: string;
}

const PARTY_LABEL = /\b(from|supplier|issuer|company|provider|insurer|vendor|merchant|landlord|employer|school|hotel|airline|venue|name|address|location|destination)\b/i;

export function fileTrace(f: FileFacts): Trace {
  const name = clean(f.name.replace(/^.*\//, ''), 160);
  const amounts = f.amounts.filter((a) => Number.isFinite(a.value) && /^[A-Z]{3}$/.test(a.currency)).map((a) => ({ label: a.label, minor: Math.round(a.value * 100), currency: a.currency, role: roleOf(a.label) }));
  const lines = [
    `${dayOf(f.at)} · document in Drive · ${f.docType} · ${name}`, clean(f.summary, 600),
    ...(f.action ? [`To do: ${clean(f.action, 300)}`] : []),
    ...(f.keyFacts.length ? [`Facts: ${f.keyFacts.map((k) => `${k.label}: ${k.value}`).join('; ')}`] : []),
    ...(f.dates.length ? [`Dates: ${f.dates.map((d) => `${d.label} ${d.date}`).join('; ')}`] : []),
    // Written as an email's are, so "£412" said back is found on the card.
    ...(amounts.length ? [`Amounts: ${amounts.map((a) => `${a.label} ${money(a.minor, a.currency)}`).join('; ')}`] : []),
  ];
  const t = placed({
    ref: `file:${f.fileId}`, stream: 'file', day: dayOf(f.at), dates: [...new Set(f.dates.map((d) => d.date).filter((d) => DAY.test(d)))].sort(),
    title: name, text: lines.join('\n'), names: uniq(f.keyFacts.filter((k) => PARTY_LABEL.test(k.label)).map((k) => k.value)),
    amounts: amounts.map(({ minor, currency, role }) => ({ minor, currency, role })),
    href: `/drive?file=${encodeURIComponent(f.fileId)}`, asks: !!f.action, ...quiet(null, `${name} ${f.summary}`),
  });
  // The folder he keeps it in says something its name does not.
  const folder = guessContexts({ stream: 'file', title: f.name, text: '', names: [] });
  return { ...t, contexts: [...new Set([...t.contexts!, ...folder])] };
}

export function tripTrace(t: { id: string; title: string; destination: string; startDate: string; endDate: string; status: string }): Trace {
  return placed({
    ref: `trip:${t.id}`, stream: 'trip', day: t.startDate, dates: [t.startDate, t.endDate], span: { from: t.startDate, to: t.endDate },
    title: clean(t.title, 160), text: `Trip (${t.status}): ${clean(t.title, 160)}, ${clean(t.destination, 120)}, ${t.startDate} to ${t.endDate}`,
    names: uniq(t.destination.split(',')), amounts: [], href: `/trips/${encodeURIComponent(t.id)}`, asks: false,
  });
}

/** His own words, and jkai's one line on where it got to. Never an answer: it can quote a page, and a page is someone else's. */
export function chatTrace(c: { id: string; title: string; opening: string; gotTo?: string; at: string }): Trace {
  const title = clean(c.title, 160) || clean(c.opening, 80) || 'A chat';
  return placed({
    ref: `chat:${c.id}`, stream: 'chat', day: dayOf(c.at), dates: [], title,
    text: `${dayOf(c.at)} · chat with jkai: ${title}${c.opening ? `\nHe asked: ${clean(c.opening, 300)}` : ''}${c.gotTo ? `\n${clean(c.gotTo, 340)}` : ''}`,
    names: [], amounts: [], href: `/jkai?c=${encodeURIComponent(c.id)}`, asks: false, ...quiet(null, `${title} ${c.opening}`),
  });
}

export function researchTrace(r: { id: string; topic: string; status: string; at: string }): Trace {
  const title = clean(r.topic, 160);
  return placed({ ref: `research:${r.id}`, stream: 'research', day: dayOf(r.at), dates: [], title, text: `${dayOf(r.at)} · research he asked for (${r.status}): ${title}`, names: [], amounts: [], href: `/deepdive/${encodeURIComponent(r.id)}`, asks: false, ...quiet(null, title) });
}

export function activityTrace(a: { id: string; name: string; type: string; at: string; distanceM: number | null; durationS: number }): Trace {
  const day = dayOf(a.at);
  const km = a.distanceM ? `, ${(a.distanceM / 1000).toFixed(1)} km` : '';
  return placed({ ref: `activity:${a.id}`, stream: 'activity', day, dates: [day], title: clean(a.name, 120), text: `${day} · ${a.type.replace(/_/g, ' ')}: ${clean(a.name, 120)}${km}, ${Math.round(a.durationS / 60)} min`, names: [], amounts: [], href: '/health/activities', asks: false });
}

/** A place he has named, and the days his phone was there. */
export function placeTrace(p: { id: string; label: string; kind: string; days: string[] }): Trace | null {
  const days = [...new Set(p.days)].sort();
  if (!days.length) return null;
  const label = clean(p.label, 120);
  return { ref: `place:${p.id}`, stream: 'place', day: days[days.length - 1], dates: days, title: label, text: `His phone was at ${label} (${p.kind}) on ${days.join(', ')}`, names: uniq([label]), amounts: [], href: '/home/people/places', asks: false };
}

/** An outing somebody in the household made, from their phone: `family.ts` says which are worth a trace. */
export function outingTrace(o: { id: string; who: string[]; names: string[]; place: string; kind: string; day: string; from: string; to: string; minutes: number; contexts: Context[]; at: { lat: number; lon: number }; href: string }): Trace {
  const place = clean(o.place, 120), who = listed(o.names);
  return {
    ref: `family:${o.id}`, stream: 'family', day: o.day, dates: [o.day], title: `${who} at ${place}`,
    text: `${who} ${o.names.length > 1 ? 'were' : 'was'} at ${place} (${o.kind}) on ${o.day}, from ${o.from} to ${o.to}. From their ${o.names.length > 1 ? 'phones' : 'phone'}: it happened.`,
    names: uniq([place]), amounts: [], href: o.href, asks: false, quiet: true, who: o.who, contexts: o.contexts, at: { name: place, ...o.at }, standing: 'record',
  };
}

/** Something they usually do on that weekday. A habit, and never a booking. */
export function usualTrace(u: { id: string; who: string[]; names: string[]; what: string; place: string | null; day: string; weekday: string; hours: { from: string; to: string }; clock: string; chance: number; went: number; of: number; contexts: Context[]; at: { lat: number; lon: number } | null; href: string }): Trace {
  const who = listed(u.names), what = clean(u.what, 120);
  return {
    ref: `family:${u.id}`, stream: 'family', day: u.day, dates: [u.day], title: `${who}, usually ${what} on ${u.weekday}s`,
    text: `PREDICTED, and not in any diary: ${who} usually ${u.names.length > 1 ? 'go' : 'goes'} to ${u.place ? `${what} (${clean(u.place, 120)})` : what} on ${u.weekday}s, about ${u.clock}. ${u.went} of the last ${u.of}. Next: ${u.day}. Nobody has said they are going.`,
    names: u.place ? uniq([u.place]) : [], amounts: [], href: u.href, asks: false, quiet: true, fixed: true, habit: u.chance, who: u.who, contexts: u.contexts, hours: u.hours,
    ...(u.place && u.at ? { at: { name: clean(u.place, 120), ...u.at } } : {}), standing: 'record',
  };
}
const listed = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? 'Somebody') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function recordingTrace(c: { id: string; title: string; summary: string; place: string | null; names: string[]; at: string }): Trace {
  const title = clean(c.title, 160) || 'A recording';
  return placed({ ref: `recording:${c.id}`, stream: 'recording', day: dayOf(c.at), dates: [], title, text: `${dayOf(c.at)} · recording: ${title}${c.place ? ` at ${clean(c.place, 80)}` : ''}\n${clean(c.summary, 500)}`, names: uniq([...c.names, ...(c.place ? [c.place] : [])]), amounts: [], href: null, asks: false, ...quiet(null, `${title} ${c.summary}`) });
}
