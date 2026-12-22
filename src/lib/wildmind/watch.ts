// watch.ts — what the Wildmind watcher says, and what it has already said. PURE.
//
// Two things are worth telling the owner, who chose both (22 December 2026):
// a death, always and on every level, and a discovery, quietly and at most one
// a day. Nothing else in the valley is ever pushed.
//
// How a death is told once, whatever happens in between:
//
// - Wildmind gives each death an id of its own and goes on listing it after the
//   next life begins. Each pulse asks for every death since the life last seen
//   running (`Memory.life`), so a watcher that was away for a week, or a valley
//   that was, still finds them all.
// - A death is told BEFORE it is remembered as told, under a ledger row whose
//   primary key is made from its id (`ledgerId`). A crash between the two, a
//   second worker during a deploy or a repeated answer raises the same row, and
//   the database keeps the first.
// - The valley may crash and live the same minutes again, or be put back to an
//   older save and come to the same life number a second time. The same id
//   within SAME_MS is the same death; later than that it is another one.
// - `Memory.life` moves on only once every death it covers has been told, so a
//   ledger that was down for an hour loses none either.
// - Nothing from before `Memory.since`, the moment the watcher was first
//   switched on, is told.

import { createHash } from 'node:crypto';
import type { OwnerDeath, OwnerPulse } from './owner';

const TIMEZONE = 'Europe/London';

/** The day's discovery goes out from six in the evening, and not after ten: a missed one waits for the next day's. */
const DISCOVERY_FROM = 18;
const DISCOVERY_UNTIL = 22;
/** Asked for on the quarter hour, because working out the best of the day costs the valley more than a pulse. */
const DISCOVERY_EVERY_MIN = 15;
/** Deaths found waiting that ring the phone. More than this at once is a long outage, and the older ones go to the inbox. */
export const RING_MAX = 3;
/** Deaths kept. Each pulse lists only those since the life last seen, so this is many times what is needed. */
const KNOWN_MAX = 400;
/** A crash loses the valley minutes and an older save loses it hours or days, so one id inside this is one death. */
const SAME_MS = 3 * 60 * 60 * 1000;

/** A death dealt with: when its life closed (null while it runs on), and how many there were before it under the same id. */
export interface Dealt {
  id: string;
  at: number | null;
  n: number;
}

export interface Memory {
  v: 1;
  /** When the watcher was first switched on. */
  since: string;
  /** The life last seen running, with every death before it told. */
  life: number | null;
  /** Deaths told, or from before `since`; the newest last. */
  deaths: Dealt[];
  /** Where the next discovery is counted from (a minute of one life, seen `at`), and the day the last was told on. Null until the valley first answers. */
  discovery: { life: string; minute: number; at: string; day: string | null } | null;
}

export function blank(now: Date): Memory {
  return { v: 1, since: now.toISOString(), life: null, deaths: [], discovery: null };
}

const isDealt = (x: unknown): x is Dealt => {
  const d = x as Partial<Dealt> | null;
  return !!d && typeof d.id === 'string' && (d.at === null || typeof d.at === 'number') && typeof d.n === 'number';
};

/** A stored memory, or null when it is not one. */
export function parseMemory(value: unknown): Memory | null {
  const m = value as Partial<Memory> | null;
  if (!m || typeof m !== 'object' || m.v !== 1 || typeof m.since !== 'string' || !Number.isFinite(Date.parse(m.since))) return null;
  const d = m.discovery;
  return {
    v: 1,
    since: m.since,
    life: typeof m.life === 'number' ? m.life : null,
    deaths: Array.isArray(m.deaths) ? m.deaths.filter(isDealt) : [],
    discovery:
      d && typeof d.life === 'string' && typeof d.minute === 'number' && typeof d.at === 'string'
        ? { life: d.life, minute: d.minute, at: d.at, day: typeof d.day === 'string' ? d.day : null }
        : null,
  };
}

// ---------------------------------------------------------------- the clock

// `en-CA` is the locale whose short date is the ISO one.
const DATE = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE });
const CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** The day and time in the owner's time zone, whatever the machine's is. */
export function localTime(now: Date): { day: string; hour: number; minute: number } {
  const [hour, minute] = CLOCK.format(now).split(':').map(Number);
  return { day: DATE.format(now), hour, minute };
}

/** Whether the day's discovery is still to be told, and it is the time of day to tell it. */
export function discoveryDue(memory: Memory, now: Date): boolean {
  if (!memory.discovery) return false;
  const { day, hour, minute } = localTime(now);
  return memory.discovery.day !== day && hour >= DISCOVERY_FROM && hour < DISCOVERY_UNTIL && minute % DISCOVERY_EVERY_MIN === 0;
}

// ---------------------------------------------------------------- what to ask

/** The pulse's query: every death since the life last seen, and what is new since the last discovery when one is due. */
export function pulseQuery(memory: Memory, discovery: boolean): URLSearchParams {
  const q = new URLSearchParams();
  if (memory.life !== null) q.set('from', String(memory.life));
  if (discovery && memory.discovery) {
    q.set('life', memory.discovery.life);
    q.set('since', String(Math.max(0, memory.discovery.minute)));
  }
  return q;
}

/**
 * Whether the valley's lives have been counted from the start again (its line
 * wiped, or an old one put back), so that asking from the life last seen would
 * leave deaths out.
 */
export function startedAgain(memory: Memory, pulse: OwnerPulse): boolean {
  return memory.life !== null && pulse.life.n !== null && pulse.life.n < memory.life;
}

// ---------------------------------------------------------------- deaths

/** A death still to tell, and what it is told under. */
export interface Due {
  death: OwnerDeath;
  dealt: Dealt;
}

/** Deaths still to tell, oldest first, and those from before the watcher was switched on. */
export function sortDeaths(memory: Memory, pulse: OwnerPulse): { due: Due[]; before: Dealt[] } {
  const told = new Map(memory.deaths.map((d) => [d.id, d])), since = Date.parse(memory.since);
  // The first answer ever: a life still running with one of them already dead says no time, and may be old news.
  const first = memory.discovery === null;
  const due: Due[] = [], before: Dealt[] = [];
  for (const death of [...pulse.deaths].reverse()) {
    const was = told.get(death.id);
    if (was && (was.at === null || death.at === null || Math.abs(death.at - was.at) < SAME_MS)) continue;
    const dealt = { id: death.id, at: death.at, n: was ? was.n + 1 : 0 };
    told.set(death.id, dealt);
    if (death.at === null ? first : death.at <= since) before.push(dealt);
    else due.push({ death, dealt });
  }
  return { due, before };
}

/** The memory with these deaths dealt with. `life` moves on only when none is `left` to tell. */
export function remember(memory: Memory, pulse: OwnerPulse, dealt: readonly Dealt[], left: number, now: Date): Memory {
  const fresh = new Map(dealt.map((d) => [d.id, d]));
  // A death told while its life ran on takes its time when the life closes.
  const closed = new Map(pulse.deaths.map((d) => [d.id, d.at]));
  const kept = memory.deaths.filter((d) => !fresh.has(d.id)).map((d) => (d.at === null && typeof closed.get(d.id) === 'number' ? { ...d, at: closed.get(d.id)! } : d));
  return {
    ...memory,
    deaths: [...kept, ...dealt].slice(-KNOWN_MAX),
    life: left === 0 && pulse.life.n !== null ? pulse.life.n : memory.life,
    discovery: memory.discovery ?? { life: pulse.life.id, minute: pulse.minute, at: now.toISOString(), day: null },
  };
}

/** The same words always give the same ledger row, whichever process raises it. */
export function ledgerId(what: string): string {
  const h = createHash('sha256').update(`wildmind:${what}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** What one death is told under. */
export const deathKey = (d: Dealt): string => `death:${d.id}${d.n ? `:${d.n}` : ''}`;

// ---------------------------------------------------------------- the words

const fig = (n: number) => Math.floor(n).toLocaleString('en-GB');
const days = (n: number) => `${fig(n)} ${Math.floor(n) === 1 ? 'day' : 'days'}`;

export interface Words {
  title: string;
  body: string;
}

/** `JKai has died` / `Day 4,310, of the cold. The longest life yet: the record before it was 2,356 days.` */
export function deathWords(d: OwnerDeath, earlier = 0): Words {
  const left = d.how === 'left';
  const day = d.day ?? (d.days === null ? null : Math.floor(d.days));
  const of = left ? null : d.words ? `of ${d.words}` : 'of a cause the valley does not know';
  const said = [
    [day === null ? null : `Day ${fig(day)}`, of, d.after ? `after ${d.after}` : null].filter(Boolean).join(', '),
    !d.best ? null : d.record ? `The longest life yet. The record before it was ${days(d.best.days)}.` : `The record is still ${days(d.best.days)}.`,
    earlier > 0 ? `${earlier === 1 ? 'One more death' : `${fig(earlier)} more deaths`} before this ${earlier === 1 ? 'is' : 'are'} in your alerts, from while the valley could not be reached.` : null,
  ];
  if (said[0]) said[0] = `${said[0][0].toUpperCase()}${said[0].slice(1)}.`;
  return { title: left ? `${d.name} has left the valley` : `${d.name} has died`, body: said.filter(Boolean).join(' ') };
}

/** "today", or the day the count runs from when no note went out yesterday. */
export function windowSays(from: string, now: Date): string {
  const ms = now.getTime() - Date.parse(from), day = 24 * 60 * 60 * 1000;
  if (!Number.isFinite(ms) || ms <= 1.25 * day) return 'today';
  const opts: Intl.DateTimeFormatOptions = ms < 6.5 * day ? { weekday: 'long' } : { day: 'numeric', month: 'long' };
  return `since ${new Date(from).toLocaleDateString('en-GB', { ...opts, timeZone: TIMEZONE })}`;
}

type Discovery = NonNullable<OwnerPulse['discovery']>;

/** `New from Wren: Reed fish net` / `Cut the time on food from 3.1 hours to 45 minutes a day. The best of 7 new things today.` */
export function discoveryWords(found: Discovery & { best: NonNullable<Discovery['best']> }, from: string, now: Date): Words {
  const { best, count } = found;
  const why = best.because ?? best.does;
  return {
    title: `New from ${best.by ?? 'the valley'}: ${best.name}`,
    body: [why, count > 1 ? `The best of ${fig(count)} new things ${windowSays(from, now)}.` : null].filter(Boolean).join(' ') || 'Open it to see what it is for.',
  };
}
