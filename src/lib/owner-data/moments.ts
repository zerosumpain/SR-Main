// `moments_search`: the joined-up side of the knowledge graph, for jkai chat.
//
// SR-Jkai-Core keeps one graph note per run of photos (source
// 'photos') and puts beside it what else was going on: family calendar entries,
// emails and Drive files (its `intel/moments`). This file filters those notes
// and works out who is often together and where. Pure; ./moments.server reads.
import { normaliseName } from '$lib/intel-client/names';

export interface MomentRow {
  key: string;
  start: string;
  end: string;
  place: string | null;
  city: string | null;
  country: string | null;
  photos: number;
  sampleAssetIds: string[];
  people: string[];
  things: string[];
  calendar: { title: string; location: string | null }[];
  mail: { title: string; date: string }[];
  files: { fileId: string; name: string }[];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);
const objects = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** A photo note's metadata as Core wrote it; null when it is not a moment. */
export function toMomentRow(meta: unknown): MomentRow | null {
  const m = (meta ?? {}) as Record<string, unknown>;
  const [key, start, end] = [text(m.eventKey), text(m.start), text(m.end)];
  if (!key || !start || !end) return null;
  const place = (m.place ?? {}) as Record<string, unknown>;
  const around = (m.around ?? {}) as Record<string, unknown>;
  const [city, country] = [text(place.city), text(place.country)];
  return {
    key, start, end, city, country,
    place: [city, country].filter(Boolean).join(', ') || null,
    photos: Number(m.assetCount ?? 0) || 0,
    sampleAssetIds: strings(m.sampleAssetIds),
    people: [...new Set(objects(m.people).map((p) => text(p.name)).filter((n): n is string => !!n))],
    things: strings(m.things),
    calendar: objects(around.calendar).flatMap((e) => (text(e.title) ? [{ title: text(e.title)!, location: text(e.location) }] : [])),
    mail: objects(around.mail).flatMap((e) => (text(e.title) ? [{ title: text(e.title)!, date: text(e.date) ?? '' }] : [])),
    files: objects(around.files).flatMap((e) => (text(e.name) && text(e.fileId) ? [{ fileId: text(e.fileId)!, name: text(e.name)! }] : [])),
  };
}

export interface MomentQuery {
  people: string[];
  place: string | null;
  from: string | null;
  to: string | null;
  query: string | null;
  limit: number;
}

export class MomentArgError extends Error {}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
function day(v: unknown, name: string): string | null {
  const s = text(v);
  if (!s) return null;
  if (!DAY_RE.test(s) || Number.isNaN(Date.parse(s))) throw new MomentArgError(`${name} must be a date, YYYY-MM-DD`);
  return s;
}

export function parseMomentQuery(args: Record<string, unknown>): MomentQuery {
  // Codex sends "" for every optional argument it leaves out.
  const limit = Number(args.limit || 12);
  const q: MomentQuery = {
    people: (typeof args.people === 'string' ? [args.people] : strings(args.people)).map((p) => p.trim()).filter(Boolean).slice(0, 8),
    place: text(args.place),
    from: day(args.from, 'from'),
    to: day(args.to, 'to'),
    query: text(args.query),
    limit: Number.isFinite(limit) ? Math.min(40, Math.max(1, Math.round(limit))) : 12,
  };
  if (q.from && q.to && q.from > q.to) throw new MomentArgError('from is after to');
  return q;
}

/** Every word of `wanted` starts a word of `text`: "sam" finds "Sam Rivers", never "Samsung"'s owner's flat. */
function holds(haystack: string, wanted: string): boolean {
  const h = ` ${normaliseName(haystack)}`;
  const words = normaliseName(wanted).split(' ').filter(Boolean);
  return words.length > 0 && words.every((w) => h.includes(` ${w}`));
}

const FILLER = new Set('a an and at did for go had have in is it last of on our photo photos the time to us was we went were what when where who with'.split(' '));

/** Matching moments, newest first. All the filters given must hold. */
export function matchMoments(rows: readonly MomentRow[], q: MomentQuery): MomentRow[] {
  const words = q.query ? normaliseName(q.query).split(' ').filter((w) => w && !FILLER.has(w)) : [];
  return rows
    .filter((m) => {
      if (q.from && m.end.slice(0, 10) < q.from) return false;
      if (q.to && m.start.slice(0, 10) > q.to) return false;
      if (q.people.some((p) => !m.people.some((n) => holds(n, p)))) return false;
      // A place is where the photos say, or what the calendar entry says.
      if (q.place && ![m.place ?? '', ...m.calendar.flatMap((e) => [e.title, e.location ?? ''])].some((t) => holds(t, q.place!))) return false;
      if (!words.length) return true;
      const all = [m.place, ...m.people, ...m.things, ...m.calendar.flatMap((e) => [e.title, e.location]), ...m.mail.map((x) => x.title), ...m.files.map((f) => f.name)].filter(Boolean).join(' ');
      return holds(all, words.join(' '));
    })
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
}

/** Moments each value is in, the most often first. A moment counts once however many photos it holds. */
export function countBy(rows: readonly MomentRow[], pick: (m: MomentRow) => string[], max: number): { name: string; times: number; last: string }[] {
  const by = new Map<string, { name: string; times: number; last: string }>();
  for (const m of rows) {
    const on = m.start.slice(0, 10);
    for (const name of new Set(pick(m))) {
      const had = by.get(name);
      if (!had) by.set(name, { name, times: 1, last: on });
      else {
        had.times++;
        if (on > had.last) had.last = on;
      }
    }
  }
  return [...by.values()].sort((a, b) => b.times - a.times || b.last.localeCompare(a.last) || a.name.localeCompare(b.name)).slice(0, max);
}

/** One moment as the model reads it. Empty parts are left out. */
export function compactMoment(m: MomentRow): Record<string, unknown> {
  const [from, to] = [m.start.slice(0, 10), m.end.slice(0, 10)];
  return {
    ...(from === to ? { date: from } : { from, to }),
    time: `${m.start.slice(11, 16)} to ${m.end.slice(11, 16)}`,
    ...(m.place ? { place: m.place } : {}),
    people: m.people,
    photos: m.photos,
    ...(m.things.length ? { shows: m.things } : {}),
    ...(m.calendar.length ? { familyCalendar: m.calendar.map((e) => (e.location ? `${e.title} (${e.location})` : e.title)) } : {}),
    ...(m.mail.length ? { emails: m.mail.map((x) => x.title) } : {}),
    ...(m.files.length ? { files: m.files.map((f) => ({ name: f.name, id: f.fileId })) } : {}),
  };
}
