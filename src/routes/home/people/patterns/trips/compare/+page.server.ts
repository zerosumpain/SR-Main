import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { localClock } from '$lib/home/presence/forecast';
import { COMPARE_MAX, SPLITS, WAYS, commonRoutes, differenceIn, progressOf, runOf, runsOf, splitRuns, usualWay, wayOf, type Way } from '$lib/home/presence/trip-compare';
import { findTrip, sharedTrips, type LoggedTrip } from '$lib/home/presence/trip-log';

// Journeys against each other — the OWNER's page, checked here as well as in the
// hook. `id` (up to four) picks the ones side by side; `from` and `to` a route,
// every run of which is split by `by`. Picked journeys that are all one route
// bring the route with them, and a route alone brings its latest runs.

const DOTS = 60;

export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
  event.setHeaders({ 'cache-control': 'private, no-store' });
  const { loadLog, monthsKept, tripHealth, tripPath } = await import('$lib/home/presence/trip-log.server');
  const q = event.url.searchParams, now = new Date(), today = localClock(now).date, [month] = await monthsKept();
  const view = await loadLog(month ? `${month}-01` : today, today, now), names = Object.fromEntries(view.people.map((p) => [p.subject, p.name]));
  const by = SPLITS.find((s) => s.id === q.get('by'))?.id ?? 'who';

  let picked = [...new Set(q.getAll('id'))].slice(0, COMPARE_MAX).flatMap((id) => { const t = findTrip(view.trips, id); return t ? [t] : []; });
  picked = [...new Map(picked.map((t) => [t.id, t])).values()];
  const same = picked.length > 0 && picked.every((t) => !t.loop && t.from === picked[0].from && t.to === picked[0].to) ? picked[0] : null;
  const from = q.get('from') ?? same?.from ?? null, to = q.get('to') ?? same?.to ?? null;
  const person = view.people.find((p) => p.subject === q.get('person'))?.subject ?? null;
  const all = from && to ? view.trips.filter((t) => !t.loop && t.from === from && t.to === to && (!person || t.subject === person || t.with.includes(person))) : [];
  const every = runsOf(all), asked = WAYS.find((w) => w.id === q.get('way'))?.id;
  // Split by how, it is every way there is; picked by hand, it is the way those went.
  const way: Way = by === 'how' ? 'any' : asked ?? (same && picked.every((t) => wayOf(t) === wayOf(same)) ? wayOf(same) : picked.length ? 'any' : usualWay(every));
  const runs = way === 'any' ? every : every.filter((r) => wayOf(r.trip) === way), groups = splitRuns(runs, by, (s) => names[s] ?? s), last = all.at(-1);
  if (!picked.length) picked = runs.filter((r) => r.trip.timing !== 'rough').slice(-COMPARE_MAX).reverse().map((r) => r.trip);

  // Everyone who was in the car, from the whole log and not only from the one picked.
  const company = (t: LoggedTrip) => runOf(sharedTrips(view.trips.filter((x) => x.date === t.date && x.from === t.from && x.to === t.to)).find((g) => g.some((x) => x.id === t.id)) ?? [t]).who;
  const side = await Promise.all(picked.map(async (t) => {
    const person = view.people.find((p) => p.subject === t.subject)!;
    const [points, health] = await Promise.all([tripPath(t).catch(() => []), tripHealth(person.email, t).catch(() => null)]), run = runOf([t]), steps = progressOf(points, t.start);
    return { trip: t, who: company(t), moving: run.moving, kmh: run.kmh, steps, top: steps.length > 2 ? Math.max(...steps.map((s) => s.kmh)) : null, heart: health?.heart?.average ?? null };
  }));
  return {
    way, ways: new Set(every.map((r) => wayOf(r.trip))).size,
    names, people: view.people.map(({ subject, name }) => ({ subject, name })), by, person, side,
    route: last ? { from: last.from, to: last.to, fromName: last.fromName, toName: last.toName, runs: every.length, back: view.trips.some((t) => !t.loop && t.from === last.to && t.to === last.from) } : null,
    groups: groups.map(({ runs: rs, ...g }) => ({ ...g, dots: rs.filter((r) => r.trip.timing !== 'rough').slice(-DOTS).map((r) => ({ id: r.trip.id, m: r.moving, at: r.trip.start })) })),
    difference: differenceIn(groups), routes: commonRoutes(view.trips),
  };
};
