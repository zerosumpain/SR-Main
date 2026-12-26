import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { segmentsOf } from '$lib/home/presence/day-timeline';
import { againstUsual, stepsOn } from '$lib/home/presence/trip-log';

// One journey, opened: its path off the trail, what the watch said, and the same
// person's other runs of it. The OWNER's page, checked here as well as in the hook.

export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
  event.setHeaders({ 'cache-control': 'private, no-store' });
  const { loadTrip, tripHealth, tripPath } = await import('$lib/home/presence/trip-log.server');
  const got = await loadTrip(event.params.id);
  if (!got) error(404, 'No trip with that id');
  const { trip, view } = got;
  // A time worked out twice can move the id by a few minutes: one page, one address.
  if (trip.id !== event.params.id) redirect(302, `/home/people/patterns/trips/${trip.id}`);
  const person = view.people.find((p) => p.subject === trip.subject)!;
  const [points, health] = await Promise.all([tripPath(trip).catch(() => []), tripHealth(person.email, trip).catch(() => null)]);
  const day = view.days.find((d) => d.subject === trip.subject && d.date === trip.date) ?? null;
  const daySteps = health?.steps ?? day?.steps ?? null;
  const mine = view.trips.filter((t) => t.subject === trip.subject), i = mine.findIndex((t) => t.id === trip.id), usual = againstUsual(view.trips, trip);
  const company = [...new Set([...trip.with, ...trip.met])];
  return {
    trip, person: { subject: person.subject, name: person.name }, names: Object.fromEntries(view.people.map((p) => [p.subject, p.name])),
    points, segments: segmentsOf(points), places: Object.fromEntries([trip.from, trip.to, ...trip.via].flatMap((id) => (view.places[id] ? [[id, view.places[id]]] : []))),
    home: view.homeId, health, day, daySteps, steps: stepsOn(trip, daySteps),
    usual: { ...usual, runs: usual.runs.slice(0, 40) }, runCount: usual.runs.length,
    before: mine[i - 1] ?? null, after: mine[i + 1] ?? null,
    // The same journey as the others who made it have it.
    others: company.flatMap((s) => { const t = view.trips.filter((x) => x.subject === s && x.to === trip.to && x.loop === trip.loop && Math.abs(x.end - trip.end) < 3 * 3_600_000).sort((a, b) => Math.abs(a.end - trip.end) - Math.abs(b.end - trip.end))[0]; return t ? [t] : []; }),
  };
};
