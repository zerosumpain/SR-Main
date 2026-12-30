// The one search over everything the owner has, as every page asks it: the `/`
// menu, Drive, the Intel pages. SR-Jkai-Core answers (`GET
// /api/jkai/intel/things`), the owner only; the shapes are its
// `src/lib/jkai/intel/things.ts`. Client-safe, and the same file in every app.

export type ThingKind =
  | 'trip' | 'calendar' | 'photos' | 'email' | 'file' | 'chat' | 'note' | 'recording' | 'research' | 'activity'
  | 'route' | 'place' | 'project' | 'post' | 'article' | 'workflow' | 'build' | 'collection' | 'finding' | 'memory';
export type NameGroup = 'person' | 'organisation' | 'project' | 'place' | 'topic';

export interface NameRef { id: string; name: string; group: NameGroup }
export interface Name extends NameRef {
  type: string;
  summary: string | null;
  /** How many things it is in. */
  things: number;
}

/** An email, a trip, a file, a run of photos: all one shape. */
export interface Thing {
  /** `<kind>:<id>` */
  ref: string;
  kind: ThingKind;
  title: string;
  says: string;
  /** YYYY-MM-DD, and its last day when it lasts. */
  day: string | null;
  until: string | null;
  /** Null when it has no page of its own; Connections has it. */
  href: string | null;
  names: NameRef[];
  photos?: { count: number; assets: string[] };
}
export interface WithWhy extends Thing { why: string }
/** A tie to a name, or to a thing (`kind` is set). */
export interface Tie { id: string; label: string; group: NameGroup | 'thing'; kind?: ThingKind; how: string }

export interface Found {
  q: string;
  picked: NameRef[];
  names: Name[];
  kinds: { kind: ThingKind; label: string; count: number }[];
  total: number;
  things: Thing[];
  /** Nothing had every word, so these have some of them. */
  loose: boolean;
  /** What could not be read, in words. */
  missing: string[];
  /** About it, without saying it. Asked for with `meaning`. */
  near: Thing[];
}
export interface About { name: Name | null; thing: Thing | null; ties: Tie[]; with: WithWhy[] }

export interface Ask {
  q?: string;
  names?: readonly string[];
  match?: 'all' | 'any';
  kind?: ThingKind | null;
  /** A kind the page lists its own way. */
  not?: ThingKind;
  namesMax?: number;
  limit?: number;
  from?: number;
  meaning?: boolean;
}
export type Answer<T> = { ok: true; data: T } | { ok: false; status: number };
interface Opts { signal?: AbortSignal; fetch?: typeof globalThis.fetch }

async function read<T>(pending: Promise<Response>): Promise<Answer<T>> {
  try {
    const res = await pending;
    return res.ok ? { ok: true, data: (await res.json()) as T } : { ok: false, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

// `fetch(` is spelt out: that is how each app's test finds what it asks of another.
export function findThings(ask: Ask, { signal, fetch = globalThis.fetch }: Opts = {}): Promise<Answer<Found>> {
  const p = new URLSearchParams();
  if (ask.q?.trim()) p.set('q', ask.q.trim());
  if (ask.names?.length) p.set('names', ask.names.join(','));
  if (ask.match === 'any') p.set('match', 'any');
  if (ask.kind) p.set('kind', ask.kind);
  if (ask.not) p.set('not', ask.not);
  if (ask.namesMax) p.set('names_max', String(ask.namesMax));
  if (ask.limit) p.set('limit', String(ask.limit));
  if (ask.from) p.set('from', String(ask.from));
  if (ask.meaning) p.set('meaning', '1');
  return read(fetch(`/api/jkai/intel/things?${p}`, { signal }));
}

/** One name or one thing (`me` for the owner): what it is tied to, and what goes with it. */
export const aboutThing = (id: string, { signal, fetch = globalThis.fetch }: Opts = {}): Promise<Answer<About>> =>
  read(fetch(`/api/jkai/intel/things?about=${encodeURIComponent(id)}`, { signal }));

export const KIND_WORD: Record<ThingKind, string> = {
  trip: 'Trip', calendar: 'Calendar', photos: 'Photos', email: 'Email', file: 'File', chat: 'Chat', note: 'Note', recording: 'Recording', research: 'Research', activity: 'Activity',
  route: 'Route', place: 'Saved place', project: 'Project', post: 'Post', article: 'Saved article', workflow: 'Workflow', build: 'Build', collection: 'Collection', finding: 'Daydream note', memory: 'Memory',
};
export const GROUP_WORD: Record<NameGroup, string> = { person: 'Person', organisation: 'Organisation', project: 'Project', place: 'Place', topic: 'Topic' };

/** Where Connections opens on a name, a thing, or some words. */
export const connectionsHref = (at: { about?: string; q?: string } = {}): string => {
  const p = new URLSearchParams({ tab: 'connections' });
  if (at.about) p.set('about', at.about);
  if (at.q?.trim()) p.set('q', at.q.trim());
  return `/drive?${p}`;
};
export const thingHref = (t: Pick<Thing, 'ref' | 'href'>): string => t.href ?? connectionsHref({ about: t.ref });
export const isAway = (href: string): boolean => /^https?:/.test(href);

const DATE = { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' } as const;
/** "3 May 2026", or "1 to 4 May 2026". */
export function whenOf(t: Pick<Thing, 'day' | 'until'>): string {
  if (!t.day) return '';
  const say = (d: string, o: Intl.DateTimeFormatOptions = DATE) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', o);
  if (!t.until) return say(t.day);
  const same = t.day.slice(0, 7) === t.until.slice(0, 7);
  return `${say(t.day, same ? { timeZone: 'UTC', day: 'numeric' } : t.day.slice(0, 4) === t.until.slice(0, 4) ? { timeZone: 'UTC', day: 'numeric', month: 'short' } : DATE)} to ${say(t.until)}`;
}
