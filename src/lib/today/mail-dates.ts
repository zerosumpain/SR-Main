// What is coming up, from his email and the family calendar, and the terms that
// have changed on him. The reader's facts hold a date for nearly everything (when
// a build finished, what a flight would cost in May), so most of this is saying
// no. Pure; the queries are in ./mail-asks.server.
import { normaliseName } from '$lib/intel-client/names';

/** What SR-Jkai-Core's reader found in an email, as far as these rules read it. */
export interface MailFacts {
  parties?: Array<{ name: string; role: string }>;
  amounts?: Array<{ label: string; minor: number; currency: string }>;
  dates?: Array<{ label: string; date: string; kind: string }>;
  asks?: Array<{ waitingOn: 'me' | 'them'; what: string }>;
  action?: { what: string; by: string | null } | null;
  change?: { what: string; from: string; to: string } | null;
  /** He has ticked it off. A new message in the thread replaces the facts, so it can ask again. */
  doneAt?: string;
}

/** One entry of the family calendar's copy, which SR-Jkai-Core keeps (`intel.family_calendar`). */
export interface CalendarEntry {
  title: string;
  start: string;
  end: string | null;
  location: string | null;
}

/** Who an email is with, the owner left out: the reader marks him "(me)". */
export function otherParties(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set((raw as Partial<{ name: string; role: string }>[]).filter((p) => typeof p?.name === 'string' && p.name.trim() && !/\bme\b/i.test(p.role ?? '')).map((p) => p.name!.trim()))];
}

/** Titles that come round so often they say nothing about one day. */
const ROUTINE_TIMES = 12;
function routineTitles(entries: readonly CalendarEntry[]): Set<string> {
  const n = new Map<string, number>();
  for (const e of entries) n.set(normaliseName(e.title), (n.get(normaliseName(e.title)) ?? 0) + 1);
  return new Set([...n].filter(([, c]) => c > ROUTINE_TIMES).map(([t]) => t));
}

const STOP = new Set('the and for with from your our you this that have has was were will are all day days week weekend trip visit holiday party family meeting call time school home house work birthday dinner lunch please thank order booking confirmation email january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday'.split(' '));
/** Words distinctive enough to tie two texts together. */
export const tellingWords = (text: string): string[] => [...new Set(normaliseName(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)))];

export interface DatedMail {
  id: string;
  title: string | null;
  at: string;
  kind: string | null;
  category: string | null;
  senderDomain: string | null;
  url: string | null;
  facts: MailFacts;
}

export interface Coming {
  id: string;
  /** YYYY-MM-DD */
  day: string;
  days: number;
  what: string;
  /** Who it is from; null for the calendar. */
  from: string | null;
  /** The email it was read in; null for the calendar. */
  mailId: string | null;
  title: string | null;
  url: string | null;
  amount: { minor: number; currency: string } | null;
  category: string;
}

export interface Changed {
  id: string;
  at: string;
  what: string;
  was: string | null;
  now: string;
  from: string | null;
  title: string | null;
  url: string | null;
}

export const COMING_DAYS = 60;
export const COMING_CATEGORIES = ['bill', 'renewal', 'subscription', 'statement', 'school', 'appointment', 'travel', 'delivery', 'receipt', 'personal', 'security'] as const;
export const CHANGED_CATEGORIES = ['bill', 'renewal', 'subscription', 'statement', 'appointment', 'travel', 'security', 'school'] as const;
/** Kinds of date with something at stake. An ordinary event counts only where he is likely to be at it. */
const STAKES = new Set(['due', 'renewal', 'expiry', 'delivery']);
const HIS_EVENTS = new Set(['school', 'appointment', 'travel']);
/** A flight he is watching the price of is not a flight he is on. */
export const WATCHED = /\btracked (flight|route)\b|\bprice alert\b|\blast call\b/i;
const SPENT = /\b(delivered|delivery confirmed|usage period|email (date|sent)|(e?mail|message) sent|cooling[- ]off|last day to cancel|validity)\b/i;

/** Labels that say only that there is a date: the email's own title says more. */
const VAGUE = /^(event|workshop|appointment|meeting|webinar)?\s*(start\s+)?(date|day|time)(\s+and\s+time)?$/i;

const DAY = 86_400_000;
const london = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
const between = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/** "Payment due (within 10 days of invoice date)" as "Payment due". */
export function shortWords(s: string, max = 80): string {
  const t = s.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  const c = t.charAt(0).toUpperCase() + t.slice(1);
  return c.length > max ? `${c.slice(0, max - 1).trimEnd()}…` : c;
}

const whoFrom = (m: DatedMail) => otherParties(m.facts.parties)[0] ?? m.senderDomain;

/** Soonest first: one line per sender and day, and nothing the calendar already has. */
export function comingUp(mail: readonly DatedMail[], calendar: readonly CalendarEntry[], now: Date, opts: { days?: number; skip?: ReadonlySet<string> } = {}): Coming[] {
  const today = london(now);
  const within = (day: string) => day >= today && between(today, day) <= (opts.days ?? COMING_DAYS);
  const routine = routineTitles(calendar);
  const out: Coming[] = [];
  const seen = new Set<string>();
  for (const e of calendar) {
    const day = e.start.length === 10 ? e.start : london(new Date(e.start));
    const key = `${day} ${e.title.toLowerCase()}`;
    if (!within(day) || seen.has(key) || routine.has(normaliseName(e.title))) continue;
    seen.add(key);
    out.push({ id: `cal:${key}`.slice(0, 180), day, days: between(today, day), what: e.title, from: null, mailId: null, title: null, url: null, amount: null, category: 'calendar' });
  }
  const diary = [...out];
  // The latest email about a day has the last word on it.
  for (const m of [...mail].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    if (m.facts.doneAt || opts.skip?.has(m.id) || m.kind === 'bulk' || WATCHED.test(m.title ?? '')) continue;
    if (!(COMING_CATEGORIES as readonly string[]).includes(m.category ?? '')) continue;
    const from = whoFrom(m);
    for (const d of m.facts.dates ?? []) {
      if (!within(d.date) || SPENT.test(d.label) || !(STAKES.has(d.kind) || HIS_EVENTS.has(m.category!))) continue;
      if (m.category === 'receipt' && d.kind !== 'renewal' && d.kind !== 'due') continue;
      const key = `${m.senderDomain} ${d.date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const words = new Set(tellingWords(`${m.title ?? ''} ${from ?? ''} ${d.label}`));
      if (diary.some((e) => e.day === d.date && tellingWords(e.what).some((w) => words.has(w)))) continue;
      // Nothing ties an amount to a date, so only a lone one can be trusted to be its.
      const a = STAKES.has(d.kind) && m.facts.amounts?.length === 1 ? m.facts.amounts[0] : undefined;
      out.push({ id: `${m.id}:${d.date}`, day: d.date, days: between(today, d.date), what: shortWords(VAGUE.test(d.label) && m.title ? m.title : d.label || d.kind), from, mailId: m.id, title: m.title, url: m.url, amount: a ? { minor: a.minor, currency: a.currency } : null, category: m.category! });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || Number(a.mailId !== null) - Number(b.mailId !== null));
}

/** Prices and terms that moved on something he has, newest first. */
export function termsChanged(mail: readonly DatedMail[], limit = 8): Changed[] {
  const seen = new Set<string>();
  return [...mail]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .flatMap((m): Changed[] => {
      const c = m.facts.change;
      if (!c?.what || !c.to || m.facts.doneAt || m.kind === 'bulk' || WATCHED.test(m.title ?? '') || !(CHANGED_CATEGORIES as readonly string[]).includes(m.category ?? '')) return [];
      const key = `${m.senderDomain} ${tellingWords(c.what).slice(0, 3).join(' ')}`;
      if (seen.has(key)) return [];
      seen.add(key);
      const was = c.from && !/not stated|unknown/i.test(c.from) ? c.from : null;
      return [{ id: m.id, at: m.at, what: shortWords(c.what, 120), was, now: c.to, from: whoFrom(m), title: m.title, url: m.url }];
    })
    .slice(0, limit);
}

/** Other people see the front page: nothing about cards, sign-ins, school or health is written large on it. */
const QUIET = new Set(['statement', 'security', 'school']);
const HEALTH = /\b(treatment|prescription|medic\w*|clinic\w*|hospital|surgery|patient|pharmac\w*|dentist|dental|doctor|therap\w*|weight[- ]loss|blood|scan|test results?|appointment with)\b/i;
export const forTheWall = (x: { category: string | null; words: string }): boolean =>
  !QUIET.has(x.category ?? '') && !HEALTH.test(x.words) && !/\b(credit card|overdraft|loan|debt|arrears|balance)\b/i.test(x.words);
