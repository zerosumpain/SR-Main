/**
 * What a run is tied to, and why.
 *
 * Other runs of the same owner: the same pages, one started from the other,
 * names few runs share, and findings close in meaning. The owner's runs are
 * also matched, by title and name only, to what this site can read cheaply.
 * A tie put aside stays put aside: its row remains, so it is never made again.
 */
import { and, desc, eq, inArray, isNotNull, isNull, like, ne, or, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import {
  blogPosts, entities, newsFavourites, researchDocuments, researchLinks, researchSessions, sources, trip, workflowFiles,
  type ResearchLink, type ResearchSession,
} from '$lib/db/schema';
import { searchResearch } from '$lib/deepdive/research-search';
import { PROJECT_CARDS } from '$lib/projects/cards';
import type { StepHandler } from './drain.server';
import { terms } from './steps/relevance';

export interface Found {
  toKind: 'research' | 'blog' | 'trip' | 'project' | 'news' | 'file';
  toRef: string;
  title: string;
  href: string | null;
  reason: string;
  how: 'parent' | 'same-page' | 'names' | 'meaning' | 'title' | 'folder';
  score: number;
}

export class LinkError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'LinkError';
  }
}

const runHref = (id: string) => `/research/${id}`;
/** A name held by more runs than this says nothing about any two of them. */
const RARE_IN = 3;
const MEANING_MIN = 0.55;
const ONE_HIT_MIN = 0.65;

const listed = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));

// ---- Other runs -------------------------------------------------------------

async function family(run: ResearchSession): Promise<Found[]> {
  const rows = await db
    .select()
    .from(researchSessions)
    .where(and(
      eq(researchSessions.principalId, run.principalId),
      or(eq(researchSessions.parentSessionId, run.id), run.parentSessionId ? eq(researchSessions.id, run.parentSessionId) : sql`false`),
    ));
  return rows.map((r) => ({
    toKind: 'research', toRef: r.id, title: r.topic, href: runHref(r.id), how: 'parent', score: 1,
    reason: r.id === run.parentSessionId ? 'This run was started from it.' : 'It was started from this run.',
  }));
}

async function samePages(run: ResearchSession): Promise<Found[]> {
  const mine = await db.select({ d: sources.documentId }).from(sources).where(and(eq(sources.sessionId, run.id), isNotNull(sources.documentId)));
  const ids = mine.map((m) => m.d!);
  if (!ids.length) return [];
  const rows = await db
    .select({ id: researchSessions.id, topic: researchSessions.topic, page: researchDocuments.title, url: researchDocuments.url })
    .from(sources)
    .innerJoin(researchSessions, eq(researchSessions.id, sources.sessionId))
    .innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
    .where(and(inArray(sources.documentId, ids), ne(sources.sessionId, run.id), eq(researchSessions.principalId, run.principalId)));
  const by = new Map<string, { topic: string; pages: string[] }>();
  for (const r of rows) {
    const e = by.get(r.id) ?? { topic: r.topic, pages: [] };
    e.pages.push(r.page || r.url);
    by.set(r.id, e);
  }
  return [...by].map(([id, e]) => ({
    toKind: 'research', toRef: id, title: e.topic, href: runHref(id), how: 'same-page',
    score: Math.min(0.95, 0.55 + 0.1 * e.pages.length),
    reason: e.pages.length === 1 ? `Both read "${e.pages[0].slice(0, 90)}".` : `Both read ${e.pages.length} of the same pages.`,
  }));
}

async function sharedNames(run: ResearchSession): Promise<Found[]> {
  const res = await db.execute(sql`
    WITH mine AS (
      SELECT DISTINCT lower(name) AS n FROM entity
      WHERE session_id = ${run.id} AND length(name) >= 4 AND lower(type) NOT IN ('location', 'place', 'date')
    ), holders AS (
      SELECT DISTINCT lower(e.name) AS n, e.session_id, e.name, r.topic
      FROM entity e JOIN research_session r ON r.id = e.session_id
      WHERE lower(e.name) IN (SELECT n FROM mine) AND r.principal_id = ${run.principalId}
    ), rare AS (
      SELECT n FROM holders GROUP BY n HAVING count(DISTINCT session_id) <= ${RARE_IN}
    )
    SELECT session_id AS id, topic, array_agg(DISTINCT name ORDER BY name) AS names
    FROM holders WHERE n IN (SELECT n FROM rare) AND session_id <> ${run.id}
    GROUP BY session_id, topic
  `);
  const rows = (res as unknown as { rows: Array<{ id: string; topic: string; names: string[] }> }).rows;
  return rows.flatMap((r) => {
    const names = [...new Map(r.names.map((n) => [n.toLowerCase(), n])).values()];
    // One shared single word is as likely chance as not.
    if (names.length < 2 && !/\s/.test(names[0] ?? '')) return [];
    return [{
      toKind: 'research' as const, toRef: r.id, title: r.topic, href: runHref(r.id), how: 'names' as const,
      score: Math.min(0.8, 0.3 + 0.1 * names.length),
      reason: `Both mention ${listed(names.slice(0, 3))}, which few other runs do.`,
    }];
  });
}

async function sameMeaning(run: ResearchSession): Promise<Found[]> {
  const summary = (run.report as { executive_summary?: string } | null)?.executive_summary ?? '';
  let hits: Awaited<ReturnType<typeof searchResearch>>;
  try {
    hits = await searchResearch(`${run.topic}\n${summary}`.slice(0, 2000), { topK: 30, minSim: MEANING_MIN, factsOnly: true });
  } catch (err) {
    console.warn('[research] no search by meaning this time:', err instanceof Error ? err.message : err);
    return [];
  }
  const others = [...new Set(hits.map((h) => h.sessionId))].filter((id) => id !== run.id);
  if (!others.length) return [];
  const same = new Set(
    (await db.select({ id: researchSessions.id }).from(researchSessions).where(and(inArray(researchSessions.id, others), eq(researchSessions.principalId, run.principalId)))).map((r) => r.id),
  );
  return others.filter((id) => same.has(id)).flatMap((id) => {
    const mine = hits.filter((h) => h.sessionId === id);
    const best = mine[0];
    if (mine.length < 2 && best.score < ONE_HIT_MIN) return [];
    return [{
      toKind: 'research' as const, toRef: id, title: best.sessionTopic, href: runHref(id), how: 'meaning' as const, score: Math.min(0.9, best.score),
      reason: `It found something close to this question: "${best.passage.slice(0, 140)}"`,
    }];
  });
}

// ---- The rest of the site ---------------------------------------------------

const phrase = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/**
 * Does this title belong with this text? The whole title (two words or more)
 * appearing in it, or most of its telling words. One common word is not enough.
 */
export function titleMatch(title: string, about: string): string | null {
  const whole = phrase(title);
  if (whole.trim().includes(' ') && phrase(about).includes(whole)) return `This research names "${title}".`;
  const want = terms(title);
  if (want.length < 2) return null;
  const have = new Set(terms(about));
  const shared = want.filter((t) => have.has(t));
  if (shared.length < 3 && !(shared.length === 2 && want.length === 2)) return null;
  if (shared.length / want.length < 0.6) return null;
  const words = title.split(/[^\p{L}\p{N}'’]+/u).filter((w) => terms(w).some((t) => shared.includes(t)));
  return `The title shares ${listed(words.slice(0, 4).map((w) => `"${w}"`))} with this research.`;
}

async function siteThings(run: ResearchSession): Promise<Found[]> {
  // The site's own material is the owner's.
  if (run.principalId !== 'owner') return [];
  const goals = Array.isArray(run.goals) ? (run.goals as unknown[]).join(' ') : '';
  const names = await db.select({ name: entities.name }).from(entities).where(eq(entities.sessionId, run.id)).limit(200);
  const asked = `${run.topic} ${goals}`;
  const about = `${asked} . ${names.map((n) => n.name).join(' . ')}`;
  const out: Found[] = [];
  const add = (f: Omit<Found, 'how' | 'score'> & Partial<Pick<Found, 'how' | 'score'>>) => out.push({ how: 'title', score: 0.4, ...f });

  const posts = await db.select({ slug: blogPosts.slug, title: blogPosts.title }).from(blogPosts).where(eq(blogPosts.status, 'published'));
  for (const p of posts) {
    const reason = titleMatch(p.title, about);
    if (reason) add({ toKind: 'blog', toRef: p.slug, title: p.title, href: `/blog/${p.slug}`, reason });
  }
  const trips = await db.select({ id: trip.id, title: trip.title, destination: trip.destination }).from(trip);
  for (const t of trips) {
    const place = t.destination?.split(',')[0]?.trim();
    // The place must be in the question itself: a page may mention anywhere.
    const reason = place && place.length > 3 && phrase(asked).includes(phrase(place)) ? `The question names ${place}, where this trip goes.` : titleMatch(t.title, asked);
    if (reason) add({ toKind: 'trip', toRef: t.id, title: t.title, href: `/trips/${t.id}`, reason });
  }
  for (const card of PROJECT_CARDS) {
    const name = card.title.split(' — ')[0];
    const reason = titleMatch(name, about);
    if (reason) add({ toKind: 'project', toRef: card.href, title: card.title, href: card.href, reason });
  }
  const saved = await db
    .select({ key: newsFavourites.newsKey, title: newsFavourites.title, url: newsFavourites.url })
    .from(newsFavourites)
    .orderBy(desc(newsFavourites.createdAt))
    .limit(300);
  for (const n of saved) {
    const reason = titleMatch(n.title, asked);
    if (reason) add({ toKind: 'news', toRef: n.key, title: n.title, href: n.url, reason: `A story you saved. ${reason}` });
  }
  if (run.driveFolder) {
    const files = await db
      .select({ id: workflowFiles.id, name: workflowFiles.name })
      .from(workflowFiles)
      .where(and(like(workflowFiles.name, `${run.driveFolder.replace(/[\\%_]/g, '\\$&')}/%`), eq(workflowFiles.principalId, 'owner')))
      .limit(30);
    for (const f of files) {
      add({
        toKind: 'file', toRef: f.id, title: f.name.split('/').pop() ?? f.name, href: `/drive?file=${encodeURIComponent(f.id)}`,
        reason: 'Kept in this run’s folder in Drive.', how: 'folder', score: 0.3,
      });
    }
  }
  return out;
}

// ---- Keeping them -----------------------------------------------------------

export async function findLinks(run: ResearchSession): Promise<Found[]> {
  const all = (await Promise.all([family(run), samePages(run), sharedNames(run), sameMeaning(run), siteThings(run)])).flat();
  // One tie for each thing: the strongest reason is the one shown.
  const best = new Map<string, Found>();
  for (const f of all) {
    const key = `${f.toKind}:${f.toRef}`;
    if (f.score > (best.get(key)?.score ?? 0)) best.set(key, f);
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

export async function connect(run: ResearchSession): Promise<number> {
  const found = await findLinks(run);
  if (!found.length) return 0;
  await db
    .insert(researchLinks)
    .values(found.map((f) => ({ sessionId: run.id, ...f })))
    .onConflictDoUpdate({
      target: [researchLinks.sessionId, researchLinks.toKind, researchLinks.toRef],
      set: { title: sql`excluded.title`, href: sql`excluded.href`, reason: sql`excluded.reason`, how: sql`excluded.how`, score: sql`excluded.score` },
      // A tie put aside, or made by hand, is the owner's and is left as he set it.
      setWhere: and(isNull(researchLinks.dismissedAt), ne(researchLinks.how, 'added')),
    });
  return found.length;
}

export const connectRun: StepHandler = async ({ step }) => {
  const [run] = step.sessionId ? await db.select().from(researchSessions).where(eq(researchSessions.id, step.sessionId)).limit(1) : [];
  if (!run) return { note: 'That research run no longer exists', skipped: true };
  const n = await connect(run);
  return { note: n ? `Found ${n} ${n === 1 ? 'connection' : 'connections'}` : 'Found nothing it connects to', result: { connections: n } };
};

export interface RelatedRun {
  id: string;
  topic: string;
  href: string;
  reason: string;
  how: string;
  score: number;
}

/** Runs tied to this one, whichever of the two noticed. */
export async function relatedRuns(id: string): Promise<RelatedRun[]> {
  const [run] = await db.select().from(researchSessions).where(eq(researchSessions.id, id)).limit(1);
  if (!run) return [];
  const rows = await db
    .select()
    .from(researchLinks)
    .where(and(eq(researchLinks.toKind, 'research'), or(eq(researchLinks.sessionId, id), eq(researchLinks.toRef, id))));
  const other = (l: ResearchLink) => (l.sessionId === id ? l.toRef : l.sessionId);
  // Put aside from either end is put aside.
  const aside = new Set(rows.filter((l) => l.dismissedAt).map(other));
  const kept = rows.filter((l) => !aside.has(other(l))).sort((a, b) => Number(b.sessionId === id) - Number(a.sessionId === id) || b.score - a.score);
  const ids = [...new Set(kept.map(other))];
  if (!ids.length) return [];
  const runs = new Map(
    (await db.select({ id: researchSessions.id, topic: researchSessions.topic }).from(researchSessions)
      .where(and(inArray(researchSessions.id, ids), eq(researchSessions.principalId, run.principalId)))).map((r) => [r.id, r.topic]),
  );
  return ids.flatMap((o) => {
    const l = kept.find((k) => other(k) === o)!;
    const topic = runs.get(o);
    if (!topic) return [];
    // The reason was written from the other end.
    const reason = l.sessionId !== id && l.how === 'parent' ? (run.parentSessionId === o ? 'This run was started from it.' : 'It was started from this run.') : l.reason;
    return [{ id: o, topic, href: runHref(o), reason, how: l.how, score: l.score }];
  }).sort((a, b) => b.score - a.score);
}

// ---- By hand ----------------------------------------------------------------

export async function runLinks(sessionId: string): Promise<ResearchLink[]> {
  return db.select().from(researchLinks).where(eq(researchLinks.sessionId, sessionId)).orderBy(desc(researchLinks.score));
}

export async function setDismissed(sessionId: string, linkId: string, dismissed: boolean): Promise<ResearchLink> {
  const [row] = await db
    .update(researchLinks)
    .set({ dismissedAt: dismissed ? new Date() : null })
    .where(and(eq(researchLinks.id, linkId), eq(researchLinks.sessionId, sessionId)))
    .returning();
  if (!row) throw new LinkError('That connection was not found.', 404);
  return row;
}

/** A path on this site or a web address. Anything else could run script when pressed. */
const safeHref = (href: string) => /^https?:\/\//i.test(href) || /^\/(?![/\\])/.test(href);

export async function addLink(
  run: Pick<ResearchSession, 'id' | 'principalId'>,
  o: { toSessionId?: string; href?: string; title?: string; reason?: string },
): Promise<ResearchLink> {
  let to: { toKind: string; toRef: string; title: string; href: string };
  if (o.toSessionId) {
    const [other] = await db.select().from(researchSessions).where(and(eq(researchSessions.id, o.toSessionId), eq(researchSessions.principalId, run.principalId))).limit(1);
    if (!other || other.id === run.id) throw new LinkError('That research run was not found.', 404);
    to = { toKind: 'research', toRef: other.id, title: other.topic, href: runHref(other.id) };
  } else {
    const href = o.href?.trim() ?? '';
    if (!safeHref(href) || href.length > 1000) throw new LinkError('Give a web address, or a page on this site beginning with /.');
    to = { toKind: 'page', toRef: href, title: o.title?.trim().slice(0, 300) || href, href };
  }
  const values = { sessionId: run.id, ...to, reason: o.reason?.trim().slice(0, 300) || 'You added this.', how: 'added', score: 1 };
  const [row] = await db
    .insert(researchLinks)
    .values(values)
    .onConflictDoUpdate({ target: [researchLinks.sessionId, researchLinks.toKind, researchLinks.toRef], set: { reason: values.reason, how: 'added', dismissedAt: null } })
    .returning();
  return row;
}
