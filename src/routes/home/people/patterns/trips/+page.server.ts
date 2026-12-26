import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { CATEGORIES, type Category } from '$lib/home/presence/patterns';
import type { How } from '$lib/home/presence/moves';
import { localClock } from '$lib/home/presence/forecast';
import { matching, type TripQuery } from '$lib/home/presence/trip-log';

// Every journey the household has made — the OWNER's page. Not in the access
// catalogue, so the hook refuses anyone else; the load checks again. The filters
// are the URL, so any figure on the patterns page can link to the trips under it.

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 120;
const HOWS: readonly How[] = ['walk', 'active', 'vehicle'];

export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
  event.setHeaders({ 'cache-control': 'private, no-store' });
  const { loadLog, monthsKept } = await import('$lib/home/presence/trip-log.server');
  const q = event.url.searchParams, now = new Date(), today = localClock(now).date;
  const months = await monthsKept(), first = months[0] ? `${months[0]}-01` : today;
  const date = (key: string) => { const v = q.get(key); return v && ISO.test(v) && Number.isFinite(Date.parse(v)) ? v : null; };
  const from = date('from') ?? new Date(Date.parse(`${today}T12:00:00Z`) - 27 * 86_400_000).toISOString().slice(0, 10), to = date('to') ?? today;
  const view = await loadLog(from < first ? first : from, to, now);
  const known = (key: string) => { const v = q.get(key); return v && view.people.some((p) => p.subject === v) ? v : null; };
  const weekday = /^[0-6]$/.test(q.get('weekday') ?? '') ? Number(q.get('weekday')) : null;
  const query: TripQuery = {
    person: known('person'), with: known('with'), weekday, from: null, to: null,
    place: q.get('place') && view.places[q.get('place')!] ? q.get('place') : null,
    category: (CATEGORIES.find((c) => c.id === q.get('category'))?.id ?? null) as Category | null,
    how: HOWS.find((h) => h === q.get('how')) ?? null,
  };
  const found = matching(view.trips, query).sort((a, b) => b.start - a.start);
  // The places worth offering: where these people went, most often first.
  const counts = new Map<string, number>();
  for (const t of matching(view.trips, { person: query.person })) if (t.to !== view.homeId && !t.loop) counts.set(t.to, (counts.get(t.to) ?? 0) + 1);
  if (query.place && !counts.has(query.place)) counts.set(query.place, 0);
  const sum = (f: (t: (typeof found)[number]) => number) => found.reduce((a, t) => a + f(t), 0);
  return {
    trips: found.slice(0, PAGE), total: found.length, stale: view.stale, built: months.length > 0,
    totals: { km: Math.round(sum((t) => t.km)), minutes: Math.round(sum((t) => t.minutes)), active: Math.round(sum((t) => t.activeMins)), shared: found.filter((t) => t.with.length).length, days: new Set(found.map((t) => t.date)).size },
    query: { ...query, from, to }, first,
    people: view.people.map(({ subject, name }) => ({ subject, name })),
    places: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([id, count]) => ({ id, name: view.places[id]?.name ?? 'A place', count })),
  };
};
