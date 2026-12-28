// src/lib/daydream/when-where.ts
//
// The things in one group, put in time and in place. PURE and client-safe; drawn
// by `components/jkai/daydream/engine/WhenWhere.svelte`.
//
// Time is a line for each thing. Place is seen from home: how far, and which way.
// The record keeps only that (`placeFrom`), so nothing here says where home is.

import type { LookPart } from './looks';

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const UK = { timeZone: 'Europe/London' } as const;
const days = (n: number) => n * DAY;

export interface Mark {
  /** `came`: the day it arrived. `day`, `span`, `hours`: what it is about. */
  kind: 'came' | 'day' | 'span' | 'hours';
  /** 0 to 1 along the line. */
  a: number;
  b: number;
  say: string;
}
export interface Line {
  rows: Array<{ part: LookPart; marks: Mark[] }>;
  ticks: Array<{ x: number; say: string }>;
  today: number | null;
  /** Where two or more of them are on at once. */
  meets: Array<{ a: number; b: number }>;
  say: string;
}

export const dayInWords = (d: string, year = false) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), ...UK });
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...UK });
export const hoursInWords = (h: { from: string; to: string }): string => `${clock(h.from)} to ${clock(h.to)}`;
/** Further off than this it is a detail of a paper, and would squash the rest flat. */
const BACK = 430;
const ON = 400;

/** What a thing is about, as stretches of time: its hours, its span, else each day it names. */
function stretches(p: LookPart): Array<{ kind: Mark['kind']; from: number; to: number; say: string }> {
  if (p.hours) return [{ kind: 'hours', from: Date.parse(p.hours.from), to: Date.parse(p.hours.to), say: `${dayInWords(p.hours.from.slice(0, 10))}, ${hoursInWords(p.hours)}` }];
  const span = p.span ? [{ kind: 'span' as const, from: at(p.span.from), to: at(p.span.to) + DAY, say: `${dayInWords(p.span.from)} to ${dayInWords(p.span.to)}` }] : [];
  const named = (p.days ?? []).filter((d) => !p.span || d < p.span.from || d > p.span.to).map((d) => ({ kind: 'day' as const, from: at(d), to: at(d) + DAY, say: dayInWords(d, true) }));
  return [...span, ...named];
}

export function lineOf(parts: readonly LookPart[], today: string): Line | null {
  const now = at(today);
  const near = (x: { from: number; to: number }) => x.to >= now - days(BACK) && x.from <= now + days(ON);
  const rows = parts.map((part) => ({
    part,
    about: stretches(part).filter(near),
    came: part.on && !(part.days ?? []).includes(part.on) && !part.hours ? [{ from: at(part.on), to: at(part.on) + DAY }].filter(near) : [],
  }));
  const all = rows.flatMap((r) => [...r.about, ...r.came]);
  if (!all.length) return null;
  let from = Math.min(...all.map((x) => x.from)), to = Math.max(...all.map((x) => x.to));
  const hourly = to - from <= days(1) && rows.some((r) => r.part.hours);
  // Room at both ends, and never so close that one day fills the page.
  const pad = hourly ? 3_600_000 : Math.max(days(1), (to - from) * 0.04);
  from -= pad;
  to += pad;
  if (!hourly && to - from < days(10)) { const more = (days(10) - (to - from)) / 2; from -= more; to += more; }
  // On a line of days, an hour is lost: what is on at half past five is on that day.
  if (!hourly) for (const r of rows) for (const s of r.about) if (s.kind === 'hours') { const d = at(new Date(s.from).toLocaleDateString('en-CA', UK)); Object.assign(s, { from: d, to: d + DAY }); }
  const x = (t: number) => Math.round(((t - from) / (to - from)) * 10_000) / 10_000;

  const meets: Line['meets'] = [];
  // Things that last, or are at a time: two papers naming one day have not met.
  const on = rows.flatMap((r, i) => r.about.map((s) => ({ ...s, i }))).filter((s) => s.to > now);
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
    const [a, b] = [Math.max(on[i].from, on[j].from), Math.min(on[i].to, on[j].to)];
    if (on[i].i !== on[j].i && a < b) meets.push({ a: x(a), b: x(b) });
  }
  return {
    rows: rows.map((r) => ({ part: r.part, marks: [...r.came.map((c) => ({ kind: 'came' as const, a: x(c.from), b: x(c.to), say: `came on ${dayInWords(r.part.on!, true)}` })), ...r.about.map((s) => ({ kind: s.kind, a: x(s.from), b: x(s.to), say: s.say }))] })),
    ticks: ticksOf(from, to, hourly).map((t) => ({ x: x(t.t), say: t.say })),
    today: now + DAY > from && now < to ? x(hourly ? now : now + DAY / 2) : null,
    meets: meets.filter((m, i) => meets.findIndex((o) => o.a === m.a && o.b === m.b) === i),
    say: hourly ? dayInWords(new Date(from + pad).toISOString().slice(0, 10), true) : `${dayInWords(new Date(from + pad).toISOString().slice(0, 10), true)} to ${dayInWords(new Date(to - pad - 1).toISOString().slice(0, 10), true)}`,
  };
}

function ticksOf(from: number, to: number, hourly: boolean): Array<{ t: number; say: string }> {
  const long = to - from;
  const out: Array<{ t: number; say: string }> = [];
  if (hourly || long <= days(62)) {
    const step = hourly ? Math.max(1, Math.ceil(long / 3_600_000 / 6)) * 3_600_000 : Math.max(1, Math.ceil(long / DAY / 6)) * DAY;
    for (let t = Math.ceil(from / step) * step; t < to; t += step) out.push({ t, say: hourly ? clock(new Date(t).toISOString()) : dayInWords(new Date(t).toISOString().slice(0, 10)) });
    return out;
  }
  const every = Math.ceil(long / days(30.4) / 6);
  const d = new Date(from);
  for (let m = d.getUTCMonth() + 1; ; m += every) {
    const t = Date.UTC(d.getUTCFullYear(), m, 1);
    if (t >= to) return out;
    out.push({ t, say: new Date(t).toLocaleDateString('en-GB', { month: 'short', ...(new Date(t).getUTCMonth() < every || !out.length ? { year: '2-digit' } : {}), ...UK }) });
  }
}

// ── Place ───────────────────────────────────────────────────────────────────

/** Rings, in kilometres. Each is the same step further out, so a school run and a flight fit in one picture. */
const RINGS = [2, 10, 50, 250, 1000, 5000, 20_000];
/** 0 at home, 1 at the last ring. */
const out = (km: number, last: number) => Math.log1p(km) / Math.log1p(last);

export interface Dot { x: number; y: number; name: string; km: number; parts: number[] }
export interface Seen { dots: Dot[]; rings: Array<{ r: number; say: string }>; /** The way the rings are written along: where there is least in the way. */ along: { x: number; y: number }; /** Furthest apart that two of them are. */ apart: { a: string; b: string; km: number } | null }

export const kmInWords = (km: number): string => (km < 1 ? 'at home, or next to it' : `about ${km < 20 ? Math.round(km) : Math.round(km / 5) * 5} km`);

/** Where the things are, from home, which is at 0, 0. Null when nothing has a place. */
export function seenFromHome(parts: readonly LookPart[]): Seen | null {
  const dots: Dot[] = [];
  parts.forEach((p, i) => {
    if (!p.at) return;
    const same = dots.find((d) => d.name === p.at!.name || (Math.abs(d.km - p.at!.km) < 1.5 && Math.abs(turn(d, p.at!.deg)) < 5));
    if (same) return void same.parts.push(i);
    dots.push({ x: p.at.deg, y: 0, name: p.at.name, km: p.at.km, parts: [i] });
  });
  if (!dots.length) return null;
  const far = Math.max(...dots.map((d) => d.km));
  const last = RINGS.find((r) => r >= far) ?? RINGS.at(-1)!;
  const seen = dots.map((d) => ({ ...d, deg: d.x })).map(({ deg, ...d }) => ({ ...d, deg, x: Math.sin((deg * Math.PI) / 180) * out(d.km, last), y: -Math.cos((deg * Math.PI) / 180) * out(d.km, last) }));
  let apart: Seen['apart'] = null;
  const trips = seen.filter((d) => d.km >= 1);
  for (const a of trips) for (const b of trips) {
    const km = Math.sqrt(Math.max(0, a.km ** 2 + b.km ** 2 - 2 * a.km * b.km * Math.cos(((a.deg - b.deg) * Math.PI) / 180)));
    if (km > (apart?.km ?? 1)) apart = { a: a.name, b: b.name, km: Math.round(km) };
  }
  const clear = (way: number) => Math.min(180, ...trips.map((d) => Math.abs(((d.deg - way + 540) % 360) - 180)));
  const way = [0, 180, 270, 90].reduce((best, w) => (clear(w) > clear(best) ? w : best));
  const along = { x: Math.round(Math.sin((way * Math.PI) / 180)), y: -Math.round(Math.cos((way * Math.PI) / 180)) };
  return { along, dots: seen.map(({ deg: _deg, ...d }) => d), rings: RINGS.filter((r) => r <= last).slice(-4).map((r) => ({ r: out(r, last), say: `${r.toLocaleString('en-GB')} km` })), apart };
}
const turn = (d: Dot, deg: number) => ((d.x - deg + 540) % 360) - 180;
