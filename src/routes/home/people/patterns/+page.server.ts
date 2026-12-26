import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { activityOf, type PersonActivity } from '$lib/home/presence/activity';
import { localClock } from '$lib/home/presence/forecast';
import { errMsg } from '$lib/home/presence/types';

// Movement patterns — the OWNER's page: ninety days of where each person goes
// and what kind of place it is, the shape of their day, who they are with,
// what they travel for what they stay, and what their steps do on the days
// they go out. Built nightly (`patterns.server`); the load only reads the
// stored report and narrows it to `?person=`. Not in the access catalogue,
// so the hook refuses anyone else; the load and the action check again.

export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
  event.setHeaders({ 'cache-control': 'private, no-store' });
  const [{ loadPatterns }, trips] = await Promise.all([import('$lib/home/presence/patterns.server'), import('$lib/home/presence/trip-log.server')]);
  const now = new Date(), today = localClock(now).date;
  // Twelve weeks of days for the activity chart; the trips themselves stay here but for the latest.
  const [report, log, ahead] = await Promise.all([
    loadPatterns(),
    trips.loadLog(new Date(Date.parse(`${today}T12:00:00Z`) - 85 * 86_400_000).toISOString().slice(0, 10), today, now).catch((err: unknown) => { console.error('[patterns] trip log not read:', errMsg(err)); return null; }),
    trips.loadAhead(now).catch(() => null),
  ]);
  const asked = event.url.searchParams.get('person');
  // A person who is not in the report is ignored, not an error — as on /home/people.
  const person = report?.people.some((p) => p.subject === asked) ? asked : null;
  const names = Object.fromEntries((log?.people ?? []).map((p) => [p.subject, p.name]));
  return {
    report, person, ahead, names,
    latest: (log?.trips ?? []).filter((t) => !person || t.subject === person).slice(-60).reverse(),
    placeNames: Object.fromEntries(Object.entries(log?.places ?? {}).map(([id, p]) => [id, p.name])),
    activity: log ? log.people.map((p) => activityOf(p.subject, log.days, today, p.child)).filter((a): a is PersonActivity => !!a) : [],
  };
};

export const actions: Actions = {
  rebuild: async (event) => {
    if (!(await isOwnerRequest(event))) error(403, 'Forbidden');
    const { runPatterns } = await import('$lib/home/presence/patterns.server');
    try {
      // Three batches of new place lookups at most, no map fetches (Overpass
      // can take minutes) and no month sums: the owner is waiting; the night does the rest.
      const r = await runPatterns(new Date(), 3, 0, false);
      return { rebuilt: r.people.length };
    } catch (err) {
      return fail(500, { error: errMsg(err) });
    }
  },
};
