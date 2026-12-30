/** Load what a made thing is made from. Dismissed findings are never used. */
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '$lib/db';
import { factEvidence, facts, researchDocuments, researchSessions, sources, type ResearchSession } from '$lib/db/schema';
import { reportOf } from '../view.server';
import { renumber, type Cite, type Finding, type Material, type RunPart } from './material';

export interface Loaded extends Material {
  /** The rows used, so the thing can be marked out of date when one changes. */
  usedSourceIds: string[];
  usedFactIds: string[];
}

export async function loadMaterial(sessionIds: string[], factIds?: string[]): Promise<Loaded> {
  const rows = sessionIds.length ? await db.select().from(researchSessions).where(inArray(researchSessions.id, sessionIds)) : [];
  const byId = new Map<string, ResearchSession>(rows.map((r) => [r.id, r]));
  const cites: Cite[] = [];
  const byPage = new Map<string, number>();
  const runs: RunPart[] = [];
  const findings: Finding[] = [];
  const usedSourceIds: string[] = [];
  const wanted = factIds?.length ? new Set(factIds) : null;

  for (const id of sessionIds) {
    const run = byId.get(id);
    if (!run) continue;
    const srcs = await db
      .select({ source: sources, doc: researchDocuments })
      .from(sources)
      .leftJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
      .where(eq(sources.sessionId, id))
      .orderBy(asc(sources.number), asc(sources.fetchedAt), asc(sources.id));
    const [rowsOfFacts, evidence] = await Promise.all([
      db.select().from(facts).where(and(eq(facts.sessionId, id), isNull(facts.dismissedAt))).orderBy(desc(facts.confidence), asc(facts.discoveredAt)),
      db.select().from(factEvidence).where(eq(factEvidence.sessionId, id)),
    ]);

    /** This run's numbers, and the shared number of each of its sources. */
    const local = new Map<number, number>();
    const bySource = new Map<string, number>();
    srcs.forEach(({ source, doc }, i) => {
      const key = doc?.key ?? source.url;
      let n = byPage.get(key);
      if (!n) {
        n = cites.length + 1;
        const own = source.url.startsWith('drive:');
        byPage.set(key, n);
        cites.push({
          n,
          url: own || !/^https?:/i.test(source.url) ? '' : source.url,
          title: source.title || doc?.title || (own ? 'A file of yours' : source.url),
          publisher: own ? null : (doc?.publisher ?? source.domain),
          date: doc?.publishedAt?.toISOString() ?? null,
          private: own,
        });
      }
      local.set(source.number ?? i + 1, n);
      bySource.set(source.id, n);
      usedSourceIds.push(source.id);
    });

    const privateSource = new Set(srcs.filter((s) => s.source.url.startsWith('drive:')).map((s) => s.source.id));
    for (const f of rowsOfFacts) {
      if (f.isCounterfactual || f.deskState === 'archived' || (wanted && !wanted.has(f.id))) continue;
      const said = evidence.filter((e) => e.factId === f.id);
      const from = said.length ? said.map((e) => e.sourceId) : [f.sourceId];
      findings.push({
        id: f.id,
        sessionId: id,
        content: f.content,
        standing: f.standing ?? 'single',
        date: f.eventDate?.toISOString() ?? null,
        quotes: said.flatMap((e) => (bySource.has(e.sourceId) ? [{ n: bySource.get(e.sourceId)!, text: e.quote, stance: e.stance }] : [])),
        cites: [...new Set(from.flatMap((s) => (bySource.has(s) ? [bySource.get(s)!] : [])))].sort((a, b) => a - b),
        private: privateSource.has(f.sourceId) || from.some((s) => privateSource.has(s)),
      });
    }

    const report = reportOf(run);
    const re = (markdown: string) => renumber(markdown, local);
    runs.push({
      id,
      topic: run.topic,
      private: privateSource.size > 0,
      summary: report?.summary ?? '',
      // A short run's answer is its summary: said once.
      answer: report && report.answer !== report.summary ? re(report.answer) : '',
      sections: (report?.sections ?? []).map((s) => ({ title: s.title, markdown: re(s.markdown) })),
      tables: (report?.tables ?? []).map((t) => ({ ...t, rows: t.rows.map((r) => r.map(re)) })),
      disputes: (report?.disputes ?? []).map((d) => d.headline),
      openQuestions: report?.openQuestions ?? [],
      wouldChange: report?.wouldChange ?? [],
    });
  }
  return { runs, findings, sources: cites, usedSourceIds, usedFactIds: findings.map((f) => f.id) };
}
