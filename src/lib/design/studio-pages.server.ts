/**
 * A real item for each kind of dynamic page the design studio can preview:
 * the newest one, by the precedent each list page sets. The studio is owner
 * only, so owner data is fine; each lookup is on its own, so one failing
 * leaves only its page out of the picker.
 *
 * Opening a sample does what opening the page does: a news story is marked
 * read, and a trip may start its guide. Nothing here opens them; the picker
 * does, when the owner chooses one.
 */
import { desc, eq } from 'drizzle-orm';
import type { RequestEvent } from '@sveltejs/kit';
import { db } from '$lib/db';
import { blogPosts, jkaiBuilds, newsStories, researchSessions } from '$lib/db/schema';
import { getAllPosts } from '$lib/blog';
import { listBriefingDays } from '$lib/briefing/dashboard.server';
import { listAllTrips } from '$lib/trips/store.server';
import { requireOwnerActivityPrincipal } from '$lib/activity/principal.server';
import { listActivityEvents } from '$lib/activity/store/events.server';
import { listActivityConnections } from '$lib/activity/store/connections.server';
import { listCollections } from '$lib/datastore';
import { listPacks } from '$lib/games/quiz-packs.server';
import { loadPeople } from '$lib/people/people.server';

type Sampler = (event: RequestEvent) => Promise<Partial<Record<string, string>>>;

const enc = encodeURIComponent;

const SAMPLERS: Sampler[] = [
  async () => {
    const posts = await getAllPosts();
    const tag = posts.find((p) => p.tags.length)?.tags[0];
    return {
      ...(posts[0] ? { '/blog/[slug]': `/blog/${enc(posts[0].slug)}` } : {}),
      ...(tag ? { '/blog/tag/[tag]': `/blog/tag/${enc(tag)}` } : {}),
    };
  },
  async () => {
    const [b] = await db.select({ id: jkaiBuilds.id }).from(jkaiBuilds).orderBy(desc(jkaiBuilds.createdAt)).limit(1);
    return b ? { '/jkai/builds/[id]': `/jkai/builds/${enc(b.id)}`, '/jkai/develop/[id]': `/jkai/develop/${enc(b.id)}` } : {};
  },
  async () => {
    const [day] = await listBriefingDays(1);
    return day ? { '/jkai/daydreams/briefing/[day]': `/jkai/daydreams/briefing/${enc(day.id)}` } : {};
  },
  async (event) => {
    const principal = await requireOwnerActivityPrincipal(event);
    const [ev] = await listActivityEvents(principal.id, { limit: 1 });
    const [conn] = await listActivityConnections(principal.id);
    return {
      ...(ev ? { '/jkai/activity/[id]': `/jkai/activity/${enc(ev.id)}` } : {}),
      ...(conn ? { '/jkai/sources/connections/[id]': `/jkai/sources/connections/${enc(conn.id)}` } : {}),
    };
  },
  async () => {
    const [s] = await db
      .select({ source: newsStories.source, id: newsStories.storyId })
      .from(newsStories)
      .orderBy(desc(newsStories.firstSeenAt))
      .limit(1);
    return s ? { '/news/[source]/[id]': `/news/${enc(s.source)}/${enc(s.id)}` } : {};
  },
  async () => {
    const [r] = await db
      .select({ id: researchSessions.id })
      .from(researchSessions)
      .where(eq(researchSessions.principalId, 'owner'))
      .orderBy(desc(researchSessions.createdAt))
      .limit(1);
    return r ? { '/research/[id]': `/research/${enc(r.id)}`, '/research/[id]/desk': `/research/${enc(r.id)}/desk` } : {};
  },
  async () => {
    const [t] = await listAllTrips();
    return t ? { '/trips/[id]': `/trips/${enc(t.id)}`, '/trips/[id]/places': `/trips/${enc(t.id)}/places` } : {};
  },
  // Admin pages, previewed with the studio's frame ticket.
  async () => {
    const [p] = await db.select({ id: blogPosts.id }).from(blogPosts).orderBy(desc(blogPosts.id)).limit(1);
    return p ? { '/admin/content/blog/[id]': `/admin/content/blog/${p.id}` } : {};
  },
  async () => {
    const [pack] = await listPacks();
    return pack ? { '/admin/content/quiz-packs/[id]': `/admin/content/quiz-packs/${enc(pack.id)}` } : {};
  },
  async () => {
    const [c] = await listCollections('owner');
    return c ? { '/admin/ai/datastore/[slug]': `/admin/ai/datastore/${enc(c.slug)}` } : {};
  },
  async () => {
    // Someone other than the owner, if there is anyone.
    const { people } = await loadPeople();
    const person = people.find((x) => x.kind !== 'owner') ?? people[0];
    return person ? { '/admin/access/[person]': `/admin/access/${enc(person.key)}` } : {};
  },
];

/** A lookup that takes longer than this is left out: the studio should not wait on one. */
const SAMPLE_TIMEOUT_MS = 4000;

const inTime = <T>(p: Promise<T>): Promise<T> =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('sample lookup timed out')), SAMPLE_TIMEOUT_MS))]);

/** Route id -> a concrete path to preview it with. Missing: no item, or its lookup failed. */
export async function samplePaths(event: RequestEvent): Promise<Record<string, string>> {
  const results = await Promise.allSettled(SAMPLERS.map((s) => inTime(s(event))));
  const out: Record<string, string> = {};
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const [route, path] of Object.entries(r.value)) if (path) out[route] = path;
  }
  return out;
}
