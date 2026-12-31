/**
 * One source of a run.
 *
 * GET gives what is known of it and the words quoted from it. The stored copy of
 * the page is for the owner only: it is somebody else's text, kept for reading.
 * POST (owner only) watches it, stops watching it, or keeps a copy in Drive.
 */
import { json, type RequestHandler } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchWatches, sources, type Source } from '$lib/db/schema';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { keepInDrive } from '$lib/research/drive.server';
import { ensureDocument } from '$lib/research/page-store.server';
import { watchDocument } from '$lib/research/watch.server';
import { sourceView } from '$lib/research/view.server';

const missing = () => json({ error: 'No such source in this run.' }, { status: 404 });

export const GET: RequestHandler<{ id: string; sourceId: string }> = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const source = await sourceView(session.id, event.params.sourceId, { withText: access.level === 'owner' });
  return source ? json(source) : missing();
};

/** A source from an old run has no stored page yet: give it one. */
async function documentFor(source: Source): Promise<string> {
  if (source.documentId) return source.documentId;
  const document = await ensureDocument({ url: source.url, title: source.title ?? '' });
  const [twin] = await db
    .select({ id: sources.id })
    .from(sources)
    .where(and(eq(sources.sessionId, source.sessionId), eq(sources.documentId, document.id)))
    .limit(1);
  // The same page twice in one run: only one row may point at it.
  if (!twin) await db.update(sources).set({ documentId: document.id }).where(eq(sources.id, source.id));
  return document.id;
}

export const POST: RequestHandler<{ id: string; sourceId: string }> = async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'write');
  if (access.level !== 'owner') return json({ error: 'Only the owner can watch or keep a page.' }, { status: 403 });
  const [source] = await db
    .select()
    .from(sources)
    .where(and(eq(sources.id, event.params.sourceId), eq(sources.sessionId, session.id)))
    .limit(1);
  if (!source) return missing();
  const body = await event.request.json().catch(() => ({}) as Record<string, unknown>);

  if (body.action === 'keep') {
    if (session.principalId !== 'owner') return json({ error: 'Only your own research can be kept in Drive.' }, { status: 403 });
    const { folder, outcomes } = await keepInDrive(session.id, [source.id]);
    const failed = outcomes.find((o) => o.status === 'failed');
    return failed ? json({ error: failed.reason ?? 'It could not be saved.' }, { status: 502 }) : json({ ok: true, folder, outcomes });
  }
  if (body.action === 'watch') {
    if (source.url.startsWith('drive:')) return json({ error: 'A file in Drive cannot be watched.' }, { status: 409 });
    const watch = await watchDocument({
      documentId: await documentFor(source),
      sessionId: session.id,
      principalId: session.principalId,
      everyHours: typeof body.everyHours === 'number' ? Math.min(720, body.everyHours) : undefined,
      important: typeof body.important === 'boolean' ? body.important : undefined,
    });
    return json({ ok: true, watch: { id: watch.id, status: watch.status, everyHours: watch.everyHours, important: watch.important } });
  }
  if (body.action === 'unwatch') {
    if (source.documentId) {
      await db
        .update(researchWatches)
        .set({ status: 'ended' })
        .where(and(eq(researchWatches.sessionId, session.id), eq(researchWatches.documentId, source.documentId)));
    }
    return json({ ok: true });
  }
  return json({ error: 'Unknown action. Use watch, unwatch or keep.' }, { status: 400 });
};
