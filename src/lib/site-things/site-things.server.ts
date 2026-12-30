// The half that reads, and leaves the copy for SR-Jkai-Core in app_settings. The
// owner's only. No table of its own: Core's role reads app_settings already.
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import { capture, plannedRoutes, trip, tripBooking, tripStay, tripWish } from '$lib/db/schema';
import { PROJECT_CARDS } from '$lib/projects/cards';
import { OWNER_ONLY_CARDS } from '$lib/projects/owner-cards.server';
import { SMALL_APPS } from '$lib/projects/small-apps.server';
import { isOwnerEmail } from '$lib/server/access';
import { setSetting } from '$lib/server/models/settings';
import { projectThing, recordingThing, routeThing, tripThing, type SiteThing, type TripPart } from './collect';

/** The key SR-Jkai-Core reads (its `SITE_THINGS_KEY`). */
export const SITE_THINGS_KEY = 'graph.site_things';

async function trips(): Promise<SiteThing[]> {
  const rows = (await db.select().from(trip)).filter((t) => isOwnerEmail(t.ownerEmail));
  if (!rows.length) return [];
  const ids = rows.map((t) => t.id);
  const [stays, wishes, bookings] = await Promise.all([
    db.select({ tripId: tripStay.tripId, name: tripStay.name, more: tripStay.address }).from(tripStay).where(inArray(tripStay.tripId, ids)),
    db.select({ tripId: tripWish.tripId, name: tripWish.title, more: tripWish.note }).from(tripWish).where(and(inArray(tripWish.tripId, ids), eq(tripWish.skipped, false))),
    db.select({ tripId: tripBooking.tripId, name: tripBooking.title, more: tripBooking.reference }).from(tripBooking).where(inArray(tripBooking.tripId, ids)),
  ]);
  const parts: TripPart[] = [...stays, ...bookings, ...wishes];
  return rows.map((t) => tripThing(t, parts));
}

const recordings = async (): Promise<SiteThing[]> =>
  (await db.select({ id: capture.id, title: capture.title, summary: capture.summary, transcript: capture.transcript, place: capture.place, entities: capture.entities, at: capture.startedAt })
    .from(capture).where(and(eq(capture.spaceId, 'owner'), eq(capture.status, 'ready')))).map(recordingThing);

const routes = async (): Promise<SiteThing[]> =>
  (await db.select({ id: plannedRoutes.id, name: plannedRoutes.name, sport: plannedRoutes.sport, distanceM: plannedRoutes.distanceM, ascentM: plannedRoutes.ascentM, notes: plannedRoutes.notes, createdAt: plannedRoutes.createdAt }).from(plannedRoutes)).map(routeThing);

const projects = (): SiteThing[] =>
  [...PROJECT_CARDS, ...OWNER_ONLY_CARDS, ...SMALL_APPS.map((a) => ({ key: a.slug, href: `/projects/${a.slug}`, title: a.title, blurb: a.blurb }))].map(projectThing);

/** Read them all and leave the copy. One that cannot be read fails the run, and the last whole copy stands. */
export async function leaveSiteThings(now: Date): Promise<Record<SiteThing['kind'], number>> {
  const [t, c, r] = await Promise.all([trips(), recordings(), routes()]);
  const p = projects();
  await setSetting(SITE_THINGS_KEY, { at: now.toISOString(), things: [...t, ...c, ...r, ...p] });
  return { trip: t.length, recording: c.length, route: r.length, project: p.length };
}
