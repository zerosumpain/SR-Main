/**
 * Watching a page for change.
 *
 * A change must be seen twice before it counts, a failed read is never a change,
 * and the stored text of a watched page moves only here, so nothing is swallowed
 * between checks. Several quiet checks stretch the gap towards a week; a change
 * brings it back.
 */
import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import {
  factEvidence,
  researchDocuments,
  researchDocumentVersions,
  researchSteps,
  researchUpdates,
  researchWatches,
  sources,
  type ResearchDocument,
  type ResearchWatch,
} from '$lib/db/schema';
import { diffText, essence, type Change } from './diff';
import { askText } from './llm.server';
import { fetchPage, readDocument, storable, textHash } from './page-store.server';
import { enqueue } from './queue.server';
import { locateQuote } from './quotes';
import { fenced, UNTRUSTED_RULE } from './untrusted';
import type { StepHandler } from './drain.server';

const HOUR = 60 * 60_000;
const WEEK_HOURS = 168;
/** A change seen once is read again this soon, or at the usual gap if that is shorter. */
const CONFIRM_HOURS = 1;
/** Changed characters beyond which a sentence from a model is worth having. */
const BIG_CHANGE = 200;

const after = (hours: number, now = Date.now()) => new Date(now + hours * HOUR);

/** Hours to the next check after `quiet` checks with nothing new. */
export function gapHours(everyHours: number, quiet: number): number {
  if (quiet < 3) return everyHours;
  return Math.max(everyHours, Math.min(WEEK_HOURS, everyHours * 2 ** (quiet - 2)));
}

export async function watchDocument(o: {
  documentId: string;
  sessionId?: string;
  principalId?: string;
  everyHours?: number;
  important?: boolean;
  endsAt?: Date;
}): Promise<ResearchWatch> {
  const principalId = o.principalId ?? 'owner';
  return db.transaction(async (tx) => {
    // One watch per page, run and person, however many callers arrive at once.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`research-watch:${o.documentId}`}, 0))`);
    const [doc] = await tx.select({ key: researchDocuments.key }).from(researchDocuments).where(eq(researchDocuments.id, o.documentId)).limit(1);
    if (!doc) throw new Error('That page is no longer stored.');
    if (doc.key.startsWith('drive:')) throw new Error('A file in Drive cannot be watched.');
    const [had] = await tx
      .select()
      .from(researchWatches)
      .where(and(
        eq(researchWatches.documentId, o.documentId),
        eq(researchWatches.principalId, principalId),
        o.sessionId ? eq(researchWatches.sessionId, o.sessionId) : isNull(researchWatches.sessionId),
      ))
      .limit(1);
    const values = {
      status: 'on',
      everyHours: Math.max(1, Math.round(o.everyHours ?? had?.everyHours ?? 24)),
      important: o.important ?? had?.important ?? false,
      endsAt: o.endsAt ?? had?.endsAt ?? null,
    };
    if (had) {
      const wake = had.status === 'on' ? {} : { nextCheckAt: new Date() };
      const [row] = await tx.update(researchWatches).set({ ...values, ...wake }).where(eq(researchWatches.id, had.id)).returning();
      return row;
    }
    const [row] = await tx
      .insert(researchWatches)
      .values({ ...values, documentId: o.documentId, sessionId: o.sessionId ?? null, principalId })
      .returning();
    return row;
  });
}

/** Queue a check for every watch that is due. Returns how many were queued. */
export async function queueDueWatches(now: Date): Promise<number> {
  return db.transaction(async (tx) => {
    // The step table's unique key does not hold for steps of no run (nulls differ), so only one queuer at a time.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('research-watch-queue', 0))`);
    await tx.update(researchWatches).set({ status: 'ended' }).where(and(eq(researchWatches.status, 'on'), lte(researchWatches.endsAt, now)));
    const due = await tx.select().from(researchWatches).where(and(eq(researchWatches.status, 'on'), lte(researchWatches.nextCheckAt, now)));
    if (!due.length) return 0;
    const keyOf = (w: ResearchWatch) => `check:${w.id}:${w.nextCheckAt.toISOString()}`;
    const known = new Map(
      (await tx
        .select({ key: researchSteps.key, status: researchSteps.status })
        .from(researchSteps)
        .where(and(eq(researchSteps.kind, 'check-page'), inArray(researchSteps.key, due.map(keyOf))))
      ).map((s) => [s.key, s.status]),
    );
    // A check that gave up never moved its watch on: move it, or it is stuck for good.
    for (const w of due.filter((w) => ['failed', 'skipped', 'done'].includes(known.get(keyOf(w)) ?? ''))) {
      await tx
        .update(researchWatches)
        .set({ nextCheckAt: after(w.everyHours, now.getTime()), failedChecks: w.failedChecks + 1, lastError: 'The last check did not finish.' })
        .where(eq(researchWatches.id, w.id));
    }
    const steps = due
      .filter((w) => !known.has(keyOf(w)))
      .map((w) => ({ sessionId: w.sessionId, kind: 'check-page' as const, key: keyOf(w), payload: { watchId: w.id } }));
    return enqueue(steps, tx);
  });
}

const nameOf = (doc: ResearchDocument) => (doc.title?.trim() || doc.url).slice(0, 120);

async function sentence(doc: ResearchDocument, changes: Change[], signal: AbortSignal): Promise<string> {
  const part = (op: Change['op']) => changes.filter((c) => c.op === op).map((c) => c.text).join('\n').slice(0, 6000);
  const counts = `${changes.filter((c) => c.op === 'added').length} passages added, ${changes.filter((c) => c.op === 'removed').length} removed.`;
  if (changes.reduce((n, c) => n + c.text.length, 0) < BIG_CHANGE) return counts;
  try {
    const out = await askText({
      system: `Say in one plain sentence, in British English, what changed on a web page. No preamble. ${UNTRUSTED_RULE}`,
      user: `${fenced('Text that was removed', part('removed'))}\n\n${fenced('Text that was added', part('added'))}`,
      signal,
    });
    return out.replace(/\s+/g, ' ').trim().slice(0, 400) || counts;
  } catch {
    // No allowance or no model: the change is still real and still worth telling.
    signal.throwIfAborted();
    return counts;
  }
}

/** Findings of one run whose quote was on the page before and is not now. */
async function goneQuotes(sessionId: string, documentId: string, before: string, now: string, exec: DbExecutor) {
  const rows = await exec
    .select({ factId: factEvidence.factId, sourceId: factEvidence.sourceId, quote: factEvidence.quote })
    .from(factEvidence)
    .innerJoin(sources, eq(sources.id, factEvidence.sourceId))
    .where(and(eq(factEvidence.sessionId, sessionId), eq(sources.documentId, documentId)));
  const gone = rows.filter((r) => locateQuote(before, r.quote) && !locateQuote(now, r.quote));
  return [...new Set(gone.map((r) => r.factId))];
}

async function sourceIdsOf(sessionId: string, documentId: string, exec: DbExecutor) {
  const rows = await exec.select({ id: sources.id }).from(sources).where(and(eq(sources.sessionId, sessionId), eq(sources.documentId, documentId)));
  return rows.map((r) => r.id);
}

export const checkPage: StepHandler = async ({ step, signal }) => {
  const watchId = String((step.payload as { watchId?: unknown }).watchId ?? '');
  const [watch] = await db.select().from(researchWatches).where(eq(researchWatches.id, watchId)).limit(1);
  if (!watch || watch.status !== 'on') return { note: 'No longer watching this page', skipped: true };
  if (watch.endsAt && watch.endsAt <= new Date()) {
    await db.update(researchWatches).set({ status: 'ended' }).where(eq(researchWatches.id, watch.id));
    return { note: 'The time for watching this page is up', skipped: true };
  }
  // A repeat of a step that already did its work.
  if (watch.lastCheckedAt && watch.lastCheckedAt >= step.createdAt) return { note: 'Already checked', skipped: true };

  const [doc] = await db.select().from(researchDocuments).where(eq(researchDocuments.id, watch.documentId)).limit(1);
  const name = nameOf(doc);
  const mark = (values: Partial<typeof researchWatches.$inferInsert>) =>
    db.update(researchWatches).set({ lastCheckedAt: new Date(), ...values }).where(eq(researchWatches.id, watch.id));

  const failed = async (error: string, gone: boolean) => {
    const failures = watch.failedChecks + 1;
    await mark({ failedChecks: failures, lastError: error, nextCheckAt: after(gapHours(watch.everyHours, failures)) });
    // Twice running before saying a page has gone, and only once.
    if (gone && failures === 2 && watch.sessionId) {
      await db.insert(researchUpdates).values({
        sessionId: watch.sessionId,
        kind: 'page-changed',
        headline: `"${name}" is no longer there`,
        sourceIds: await sourceIdsOf(watch.sessionId, doc.id, db),
        material: watch.important,
      });
    }
    return { note: `Could not check "${name}": ${error}` };
  };

  const quiet = async (values: Partial<typeof researchDocuments.$inferInsert> = {}) => {
    const unchanged = watch.unchangedChecks + 1;
    await db.update(researchDocuments).set({ fetchedAt: new Date(), fetchError: null, ...values }).where(eq(researchDocuments.id, doc.id));
    await mark({ unchangedChecks: unchanged, failedChecks: 0, lastError: null, pendingHash: null, nextCheckAt: after(gapHours(watch.everyHours, unchanged)) });
    return { note: `No change to "${name}"` };
  };

  // Nothing to compare with yet: this read is the starting point.
  if (!doc.text || doc.fetchState !== 'ok') {
    const first = await readDocument(doc.id, { signal, maxAgeMs: 0 });
    if (first.state !== 'ok' && first.state !== 'unchanged') return failed(first.document.fetchError ?? 'The page could not be read.', first.state === 'gone');
    await mark({ failedChecks: 0, lastError: null, nextCheckAt: after(watch.everyHours) });
    return { note: `Now watching "${name}"` };
  }

  // While a change is waiting to be confirmed, ask for the whole page again.
  const page = await fetchPage(doc.url, {
    signal,
    directOnly: true,
    etag: watch.pendingHash ? null : doc.etag,
    lastModified: watch.pendingHash ? null : doc.lastModified,
  });
  signal.throwIfAborted();
  if (page.state === 'unchanged') return quiet();
  if (page.state !== 'ok') return failed(page.error ?? 'The page could not be read.', page.state === 'gone');

  const before = doc.text;
  const now = storable(page.text!);
  const changes = diffText(before, now);
  const headers = { etag: page.etag ?? null, lastModified: page.lastModified ?? null };
  if (!changes.length) return quiet(headers);

  const seen = textHash(essence(now));
  if (watch.pendingHash !== seen) {
    await mark({ pendingHash: seen, unchangedChecks: 0, failedChecks: 0, lastError: null, nextCheckAt: after(Math.min(CONFIRM_HOURS, watch.everyHours)) });
    return { note: `"${name}" looks different; reading it again to be sure` };
  }

  const summary = await sentence(doc, changes, signal);
  const reported = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(researchDocuments).where(eq(researchDocuments.id, doc.id)).for('update');
    // Another watch on this page may have recorded it while we were reading.
    if (current.contentHash !== doc.contentHash) return false;
    await tx.insert(researchDocumentVersions).values({
      documentId: doc.id,
      text: before,
      contentHash: doc.contentHash ?? textHash(before),
      changes,
      summary,
    });
    await tx.update(researchDocuments).set({ text: now, contentHash: textHash(now), fetchedAt: new Date(), fetchedBy: page.via, fetchError: null, ...headers }).where(eq(researchDocuments.id, doc.id));
    // Every watch of this page hears of it now: the text they compare against has just moved.
    const watches = await tx.select().from(researchWatches).where(and(eq(researchWatches.documentId, doc.id), eq(researchWatches.status, 'on')));
    for (const w of watches) {
      await tx
        .update(researchWatches)
        .set({ lastCheckedAt: new Date(), lastChangedAt: new Date(), pendingHash: null, unchangedChecks: 0, failedChecks: 0, lastError: null, nextCheckAt: after(w.everyHours) })
        .where(eq(researchWatches.id, w.id));
      if (!w.sessionId) continue;
      const gone = await goneQuotes(w.sessionId, doc.id, before, now, tx);
      const lost = gone.length
        ? ` ${gone.length === 1 ? 'The words behind one finding are' : `The words behind ${gone.length} findings are`} no longer on the page.`
        : '';
      await tx.insert(researchUpdates).values({
        sessionId: w.sessionId,
        kind: 'page-changed',
        headline: `"${name}" has changed`,
        body: `${summary}${lost}`,
        factIds: gone,
        sourceIds: await sourceIdsOf(w.sessionId, doc.id, tx),
        material: gone.length > 0 || w.important,
      });
    }
    return true;
  });
  return { note: reported ? `"${name}" has changed: ${summary}` : `"${name}" was already brought up to date` };
};
