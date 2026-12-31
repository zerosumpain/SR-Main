// What only SR-Main's database role can read, as things for the site's one
// search (SR-Jkai-Core `src/lib/jkai/intel/things.ts`): trips, recordings,
// planned routes and projects. Pure; ./site-things.server reads and writes.
//
// This shape is a contract. Core checks it, and drops a thing it cannot read.

export interface SiteThing {
  kind: 'trip' | 'recording' | 'route' | 'project';
  id: string;
  title: string;
  says: string;
  /** Everything else it can be found by. */
  text: string;
  day: string | null;
  until: string | null;
  /** A page of this site. */
  href: string | null;
  /** Names it states outright, which the graph may know. */
  named: string[];
}

const TEXT_MAX = 12_000;
const clean = (s: string | null | undefined, max = 600) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const words = (parts: ReadonlyArray<string | null | undefined>) => clean(parts.filter(Boolean).join(' · '), TEXT_MAX);
const uniq = (xs: ReadonlyArray<string | null | undefined>) => [...new Set(xs.map((x) => clean(x, 120)).filter((x) => x.length > 2))].slice(0, 40);
const nameOf = (v: unknown): string | null => (v && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string' ? (v as { name: string }).name : null);
const dayOf = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export interface TripRow { id: string; title: string; destination: string; startDate: string; endDate: string; notes: string | null }
export interface TripPart { tripId: string; name: string; more?: string | null }

/** `parts`: its stays, wishes and bookings. A booking's reference is what ties it to the email. */
export function tripThing(t: TripRow, parts: readonly TripPart[]): SiteThing {
  const mine = parts.filter((p) => p.tripId === t.id);
  return {
    kind: 'trip', id: t.id, title: clean(t.title, 160), says: clean(t.destination, 200), text: words([t.notes, ...mine.flatMap((p) => [p.name, p.more])]),
    day: t.startDate, until: t.endDate, href: `/trips/${encodeURIComponent(t.id)}`, named: uniq([...t.destination.split(','), ...mine.map((p) => p.name)]),
  };
}

export interface CaptureRow { id: string; title: string | null; summary: string | null; transcript: string; place: unknown; entities: readonly unknown[]; at: Date }
export function recordingThing(c: CaptureRow): SiteThing {
  const place = nameOf(c.place);
  return {
    kind: 'recording', id: c.id, title: clean(c.title, 160) || clean(c.summary, 90) || 'Recording', says: clean(c.summary) || (place ? `At ${place}` : ''), text: words([place, c.transcript]),
    day: dayOf(c.at), until: null, href: '/capture', named: uniq([place, ...c.entities.map(nameOf)]),
  };
}

export interface RouteRow { id: string; name: string; sport: string; distanceM: number; ascentM: number | null; notes: string | null; createdAt: number | null }
export function routeThing(r: RouteRow): SiteThing {
  return {
    kind: 'route', id: r.id, title: clean(r.name, 160), says: [r.sport.replace(/_/g, ' '), `${(r.distanceM / 1000).toFixed(1)} km`, r.ascentM ? `${Math.round(r.ascentM)} m up` : null].filter(Boolean).join(', '), text: words([r.notes]),
    day: r.createdAt ? dayOf(new Date(r.createdAt * 1000)) : null, until: null, href: `/health/routes/${encodeURIComponent(r.id)}`, named: [],
  };
}

export const projectThing = (p: { key: string; href: string; title: string; blurb: string; chips?: string }): SiteThing => ({
  kind: 'project', id: p.key, title: clean(p.title, 160), says: clean(p.blurb), text: words([p.chips]), day: null, until: null, href: p.href.startsWith('/') ? p.href : null, named: [],
});
