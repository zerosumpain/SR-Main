/** Open one page or file, keep its text, and queue the reading of it. */
import { and, count, eq, isNull } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchDocuments, sources } from '$lib/db/schema';
import { indexSourceContent } from '$lib/deepdive/source-index';
import type { StepHandler } from '../drain.server';
import { addSource, readDocument, textHash } from '../page-store.server';
import { enqueue, MAX_ATTEMPTS } from '../queue.server';
import { linksToFollow, piecesToRead } from './relevance';
import { done, isPrivate, nameOf, once, plural, queueReads, runOf } from './run.server';

/** Pages reached by a link on another page: few, and never a link on a page that was itself reached that way. */
const LINKS_PER_PAGE = 2;
const LINKS_PER_RUN = 12;
/** A paper behind a wall often gives its abstract freely. Shorter than this says nothing. */
const ABSTRACT_CHARS = 200;

export const read: StepHandler = async ({ step, signal }) => {
  const run = await runOf(step);
  const { sourceId } = step.payload as { sourceId: string };
  const [source] = await db.select().from(sources).where(and(eq(sources.id, sourceId), eq(sources.sessionId, run.row.id))).limit(1);
  if (!source?.documentId) return { note: 'That page is no longer part of this run', skipped: true };

  const got = await readDocument(source.documentId, { signal, allowPaid: source.addedBy === 'added' });
  signal.throwIfAborted();
  let doc = got.document;
  let abstractOnly = doc.fetchedBy === 'api';
  if (!doc.text && doc.kind === 'paper' && (source.snippet?.length ?? 0) >= ABSTRACT_CHARS) {
    const text = source.snippet!;
    [doc] = await db
      .update(researchDocuments)
      .set({ text, contentHash: textHash(text), fetchState: 'ok', fetchedBy: 'api', fetchedAt: new Date() })
      .where(and(eq(researchDocuments.id, doc.id), isNull(researchDocuments.text)))
      .returning()
      .then(async (rows) => (rows.length ? rows : db.select().from(researchDocuments).where(eq(researchDocuments.id, doc.id))));
    abstractOnly = true;
  }
  if (!doc.text) {
    // Busy for a minute is not unreadable: the queue waits and tries again, up to its last try.
    if (got.passing && step.attempts < MAX_ATTEMPTS) throw new Error(doc.fetchError ?? 'The page did not answer.');
    await db.update(sources).set({ readState: 'unreadable' }).where(eq(sources.id, source.id));
    return { note: `Could not read ${nameOf(source)}: ${doc.fetchError ?? 'there was no text'}`, result: { read: false } };
  }

  const named = { title: doc.title ?? source.title, url: source.url };
  await db
    .update(sources)
    .set({ title: named.title, ...(source.readState === 'used' ? {} : { readState: 'read' }) })
    .where(eq(sources.id, source.id));

  if (!done(step, 'indexed')) {
    try {
      await indexSourceContent(run.row.id, source, doc.text);
    } catch (err) {
      // The search index can be rebuilt; the page is stored either way.
      console.warn('[research] page not indexed for search:', err instanceof Error ? err.message : err);
    }
    signal.throwIfAborted();
    await once(step, 'indexed', () => ({}));
  }

  // The text's own hash is in the key, so the same words are never studied twice in a run.
  const hash = (doc.contentHash ?? textHash(doc.text)).slice(0, 12);
  const pieces = piecesToRead(doc.text, run.question);
  await enqueue(
    pieces.map((p) => ({
      sessionId: run.row.id, kind: 'extract' as const, key: `extract:${source.id}:${hash}:${p.start}`, round: step.round,
      payload: { sourceId: source.id, start: p.start, end: p.end, hash },
    })),
  );

  const followed = await follow();
  return {
    note: `${abstractOnly ? 'Read the abstract of' : 'Read'} ${nameOf(named)}${followed ? ` and will open ${plural(followed, 'page')} it points to` : ''}`,
    result: { read: true, pieces: pieces.length, followed },
  };

  async function follow(): Promise<number> {
    // Never from a page that was itself linked, nor out of a private file, whose addresses may be private too.
    if (source.addedBy === 'link' || isPrivate(source.url)) return 0;
    const urls = linksToFollow(doc.text!, { question: run.question, scope: run.scope, from: source.url, max: LINKS_PER_PAGE });
    if (!urls.length) return 0;
    const [{ n }] = await db.select({ n: count() }).from(sources).where(and(eq(sources.sessionId, run.row.id), eq(sources.addedBy, 'link')));
    const ids: string[] = [];
    for (const url of urls.slice(0, Math.max(0, LINKS_PER_RUN - n))) {
      const added = await addSource({ sessionId: run.row.id, candidate: { url, title: '' }, addedBy: 'link', leadId: source.leadId ?? undefined });
      ids.push(added.sourceId);
    }
    return queueReads(run.row.id, step.round, ids);
  }
};
