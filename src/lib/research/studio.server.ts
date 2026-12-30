/** Working across runs: gather findings, draft from them, change a draft and check what it says. */
import { and, desc, eq, ilike, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { facts, researchArtefacts, researchSessions, sources, type ResearchArtefact } from '$lib/db/schema';
import { askJson } from './llm.server';
import { inputsOf, MakeError, startArtefact } from './make.server';
import { DRAFT_NOTE, listFindings } from './make/draft.server';
import { loadMaterial } from './make/material.server';
import { MARKS } from './marks';
import { fenced, UNTRUSTED_RULE } from './untrusted';
import { sentencesOf } from './steps/citations';
import type { ArtefactContent } from './types';

export interface Gather {
  principalId: string;
  runIds?: string[];
  kind?: string;
  standing?: string;
  text?: string;
  limit?: number;
}

export async function gather(o: Gather) {
  const like = o.text?.trim() ? `%${o.text.trim().slice(0, 200).replace(/[\\%_]/g, '\\$&')}%` : null;
  const rows = await db
    .select({
      id: facts.id, content: facts.content, standing: facts.standing, date: facts.eventDate,
      sessionId: facts.sessionId, topic: researchSessions.topic, runKind: researchSessions.kind,
      sourceTitle: sources.title, url: sources.url, number: sources.number,
    })
    .from(facts)
    .innerJoin(researchSessions, eq(researchSessions.id, facts.sessionId))
    .innerJoin(sources, eq(sources.id, facts.sourceId))
    .where(and(
      eq(researchSessions.principalId, o.principalId),
      isNull(facts.dismissedAt),
      eq(facts.isCounterfactual, false),
      ne(facts.deskState, 'archived'),
      o.runIds?.length ? inArray(facts.sessionId, o.runIds.slice(0, 50)) : undefined,
      o.kind ? eq(researchSessions.kind, o.kind) : undefined,
      // Old runs never recorded a standing: theirs rest on one source.
      o.standing ? sql`coalesce(${facts.standing}, 'single') = ${o.standing}` : undefined,
      like ? ilike(facts.content, like) : undefined,
    ))
    .orderBy(desc(facts.discoveredAt))
    .limit(Math.min(Math.max(1, Math.floor(o.limit || 100)), 300));
  return rows.map(({ url, sourceTitle, date, standing, ...f }) => ({
    ...f,
    standing: standing ?? 'single',
    date: date?.toISOString() ?? null,
    source: { title: sourceTitle || url, url: /^https?:/i.test(url) ? url : null },
  }));
}

/** The research there is to choose from, newest first, with how many findings each holds. */
export async function runChoices(principalId: string) {
  return db
    .select({
      id: researchSessions.id,
      topic: researchSessions.topic,
      findings: sql<number>`count(${facts.id}) filter (where ${facts.dismissedAt} is null and not ${facts.isCounterfactual})::int`,
    })
    .from(researchSessions)
    .leftJoin(facts, eq(facts.sessionId, researchSessions.id))
    .where(eq(researchSessions.principalId, principalId))
    .groupBy(researchSessions.id)
    .orderBy(desc(researchSessions.createdAt))
    .limit(200);
}

export interface DraftRequest {
  need: string;
  audience?: string;
  form?: string;
  words?: number;
  voice?: boolean;
  title?: string;
  sessionIds?: string[];
  factIds?: string[];
}

export function startDraft(o: DraftRequest, principalId: string): Promise<ResearchArtefact> {
  const options: Record<string, string | number | boolean> = { form: o.form || 'briefing' };
  if (typeof o.words === 'number' && o.words > 0) options.words = Math.min(3000, Math.round(o.words));
  if (o.voice === true && principalId === 'owner') options.voice = true;
  return startArtefact({ kind: 'draft', sessionIds: o.sessionIds ?? [], factIds: o.factIds, title: o.title, need: o.need, audience: o.audience, options }, principalId);
}

const draftText = (a: ResearchArtefact) => {
  const content = a.content as ArtefactContent | null;
  if (a.kind !== 'draft' || a.status !== 'ready' || content?.type !== 'markdown') throw new MakeError('That is not a finished draft.', 409);
  return content;
};

/** A new draft beside the old one, so nothing is lost. */
export function reviseDraft(a: ResearchArtefact, note: string): Promise<ResearchArtefact> {
  draftText(a);
  const said = note?.trim().slice(0, 1000);
  if (!said) throw new MakeError('Say what to change.');
  const inputs = inputsOf(a);
  return startArtefact(
    {
      kind: 'draft', sessionIds: inputs.sessionIds, factIds: inputs.factIds, title: a.title, need: inputs.need, audience: inputs.audience,
      options: { ...inputs.options, reviseOf: a.id, note: said },
    },
    a.principalId,
  );
}

/** Read the draft against its findings and record what they do not bear out, beside what code already found. */
export async function checkDraft(a: ResearchArtefact, signal?: AbortSignal): Promise<{ checked: number; unsupported: string[] }> {
  const content = draftText(a);
  const inputs = inputsOf(a);
  const m = await loadMaterial(inputs.sessionIds, inputs.factIds);
  // The draft's own citation marks and closing note are not claims.
  const body = content.markdown.split('\n## Sources')[0].replace(DRAFT_NOTE, '').replace(MARKS, '');
  const said = sentencesOf(body);
  // The model may add to what code found and never take from it: a lenient answer is not a source.
  const uncited = content.uncited ?? content.unsupported ?? [];
  if (!said.length) return { checked: 0, unsupported: uncited };
  const out = await askJson<{ unsupported?: unknown }>({
    role: 'deep',
    system: `You check a draft against research findings. A sentence is supported only if the findings state it; a figure, name or date they do not give is not supported. Greetings, questions and plain linking sentences need no support. You have no tools. ${UNTRUSTED_RULE}`,
    user: [
      fenced('Findings', listFindings(m.findings.slice(0, 80))),
      fenced('Sentences', said.map((s, i) => `${i + 1}. ${s}`).join('\n')),
      'Answer with JSON: {"unsupported": [numbers of the sentences the findings do not bear out]}',
    ].join('\n\n'),
    signal,
  });
  if (!Array.isArray(out.unsupported)) throw new MakeError('The check did not finish. Try again.', 502);
  // By number, so the model cannot put words of its own on the list.
  const unsupported = [...new Set([...uncited, ...out.unsupported.flatMap((n) => said[Number(n) - 1] ?? [])])];
  await db.update(researchArtefacts).set({ content: { ...content, unsupported, uncited } }).where(eq(researchArtefacts.id, a.id));
  return { checked: said.length, unsupported };
}
