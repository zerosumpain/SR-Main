/**
 * Making things from research: reports, a page to share, drawings, a Casebook
 * pack, chapters to listen to and drafts.
 *
 * A request writes a row and queues a `make` step. The step is safe to repeat:
 * a finished artefact is left alone, and a pack already made is not made again.
 */
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import {
  entities, facts, relationships, researchArtefacts, researchDocuments, researchSessions, researchWatches, sources,
  type ResearchArtefact, type ResearchStep,
} from '$lib/db/schema';
import { generateShareToken, hashShareToken } from '$lib/deepdive/share';
import { GiveUp, type StepHandler } from './drain.server';
import { askJson } from './llm.server';
import { enqueue, MAX_ATTEMPTS } from './queue.server';
import { fenced, UNTRUSTED_RULE } from './untrusted';
import { speakable, toChapters, type Chapter } from './make/audio';
import { CasebookError, createPack, libraryOf, packStatus, pageTexts } from './make/casebook.server';
import { drawIt, LineworkError } from './make/linework.server';
import { isForm, writeDraft } from './make/draft.server';
import { publicOnly } from './make/material';
import { loadMaterial, type Loaded } from './make/material.server';
import { MICROSITE_TEMPLATES, renderMicrosite, type MicrositeTemplate } from './make/microsite';
import { previewOf } from './make/preview';
import { markdownDocx, reportMarkdown } from './make/report';
import { chartOf, networkOf, timelineOf, type Link, type Named } from './make/svg';
import { ARTEFACT_KINDS, type ArtefactContent, type ArtefactKind, type ArtefactRequest } from './types';

export class MakeError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'MakeError';
  }
}

const KIND_WORDS: Record<ArtefactKind, string> = {
  'report-docx': 'Report (Word)', 'report-md': 'Report', microsite: 'Page', chart: 'Chart', timeline: 'Timeline', network: 'Network',
  drawing: 'Drawing', casebook: 'Casebook pack', audio: 'To listen to', draft: 'Draft',
};
/** The most a Casebook pack may be allowed to spend from here. */
export const MAX_CAP_USD = 25;
const POLL_MS = 90_000;
const MAX_POLLS = 240;

export interface Inputs {
  sessionIds: string[];
  factIds?: string[];
  need?: string;
  audience?: string;
  options: Record<string, string | number | boolean>;
  usedSourceIds?: string[];
  usedFactIds?: string[];
  share?: { hash: string; at: string } | null;
  /** When Casebook or Linework was asked to make it. */
  askedAt?: string | null;
}
export const inputsOf = (a: Pick<ResearchArtefact, 'inputs'>): Inputs => {
  const raw = (a.inputs ?? {}) as Partial<Inputs>;
  return { ...raw, sessionIds: raw.sessionIds ?? [], options: raw.options ?? {} };
};

const short = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '');
const ids = (v: unknown, max: number) => [...new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [])].slice(0, max);

function cleanOptions(raw: unknown): Inputs['options'] {
  const out: Inputs['options'] = {};
  for (const [k, v] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 20)) {
    if (typeof v === 'string') out[k] = v.slice(0, 1000);
    else if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
  }
  return out;
}

const queueStep = (artefactId: string, key = `make:${artefactId}`, runAfter?: Date) =>
  // Of no run: asked for by hand, its few model calls do not come out of a run's allowance.
  enqueue([{ sessionId: null, kind: 'make', key, payload: { artefactId }, runAfter }]);

/** Look at a pack again later. Of its run, unlike the making itself: only there is a key unique, and a poll spends nothing. */
const queuePoll = (a: ResearchArtefact, poll: number) =>
  enqueue([{ sessionId: a.sessionId, kind: 'make', key: `make:${a.id}:poll:${poll}`, payload: { artefactId: a.id, poll }, runAfter: new Date(Date.now() + POLL_MS) }]);

export async function startArtefact(r: ArtefactRequest, principalId: string): Promise<ResearchArtefact> {
  if (!(ARTEFACT_KINDS as readonly string[]).includes(r.kind)) throw new MakeError('That is not something that can be made.');
  const options = cleanOptions(r.options);
  const factIds = ids(r.factIds, 200);
  let sessionIds = ids(r.sessionIds, 8);
  // Findings picked in the studio say which runs they are from.
  if (!sessionIds.length && factIds.length) {
    sessionIds = (await db.selectDistinct({ id: facts.sessionId }).from(facts).where(inArray(facts.id, factIds))).map((f) => f.id);
    // Dropping a run would drop findings that were picked, without saying.
    if (sessionIds.length > 8) throw new MakeError('Those findings come from more than 8 pieces of research. Take some out and try again.');
  }
  if (!sessionIds.length) throw new MakeError('Choose the research to make it from.');
  const runs = await db.select().from(researchSessions).where(inArray(researchSessions.id, sessionIds));
  if (runs.length !== sessionIds.length || runs.some((s) => principalId !== 'owner' && s.principalId !== principalId)) {
    throw new MakeError('One of those research runs was not found.', 404);
  }
  if (r.kind === 'microsite') {
    options.template ??= 'long-read';
    if (!(MICROSITE_TEMPLATES as readonly string[]).includes(String(options.template))) throw new MakeError(`Choose a page shape: ${MICROSITE_TEMPLATES.join(', ')}.`);
  }
  if (r.kind === 'casebook') {
    const cap = options.capUsd;
    // Never assumed: it is money, and the owner says how much.
    if (typeof cap !== 'number' || !(cap > 0) || cap > MAX_CAP_USD) throw new MakeError(`Confirm how much Casebook may spend, up to ${MAX_CAP_USD} dollars.`);
  }
  if (r.kind === 'draft') {
    options.form ??= 'briefing';
    if (!isForm(options.form)) throw new MakeError('That is not a kind of draft.');
    if (!short(r.need, 1000)) throw new MakeError('Say what the draft is for.');
    if (options.form === 'summary' && !short(r.audience, 300)) throw new MakeError('Say who the summary is for.');
  }
  const first = runs.find((s) => s.id === sessionIds[0])!;
  const inputs: Inputs = { sessionIds, factIds: factIds.length ? factIds : undefined, need: short(r.need, 1000) || undefined, audience: short(r.audience, 300) || undefined, options };
  const [row] = await db
    .insert(researchArtefacts)
    .values({
      sessionId: first.id, principalId, kind: r.kind,
      // What is sent to others is headed by its question; the rest are told apart in a list.
      title: short(r.title, 200) || (['microsite', 'report-docx', 'report-md'].includes(r.kind) ? first.topic.slice(0, 200) : `${KIND_WORDS[r.kind]}: ${first.topic.slice(0, 150)}`),
      inputs,
    })
    .returning();
  await queueStep(row.id);
  return row;
}

// ---- Making -----------------------------------------------------------------

interface Made {
  content?: ArtefactContent;
  href?: string;
  costUsd?: number;
  note: string;
}

/** The order the findings were picked in is the order they are written from. */
const inOrder = <T extends { id: string }>(findings: T[], picked?: string[]): T[] =>
  picked?.length ? [...findings].sort((a, b) => picked.indexOf(a.id) - picked.indexOf(b.id)) : findings;

const contentHref = (id: string) => `/api/research/artefacts/${id}/content`;

async function graphOf(sessionIds: string[]): Promise<{ names: Named[]; links: Link[] }> {
  const rows = await db.select().from(entities).where(inArray(entities.sessionId, sessionIds));
  const ties = await db.select().from(relationships).where(inArray(relationships.sessionId, sessionIds));
  // The same name in two runs is one thing.
  const one = new Map<string, Named>();
  const as = new Map<string, string>();
  for (const e of rows) {
    const key = e.name.toLowerCase().trim();
    if (!one.has(key)) one.set(key, { id: e.id, name: e.name, type: e.type });
    as.set(e.id, one.get(key)!.id);
  }
  const links = ties.flatMap((t) => {
    const a = as.get(t.fromEntityId ?? '');
    const b = as.get(t.toEntityId ?? '');
    return a && b ? [{ a, b, how: t.relationshipType }] : [];
  });
  return { names: [...one.values()], links };
}

/**
 * Before asking Casebook or Linework for something that spends money. It is asked once: when
 * a worker dies after asking, or no answer comes, nobody can tell from here
 * whether the work began, and asking again could pay twice.
 */
async function askingOnce(a: ResearchArtefact, who: 'Casebook' | 'Linework'): Promise<void> {
  const [mine] = await db
    .update(researchArtefacts)
    .set({ inputs: merged({ askedAt: new Date().toISOString() }) })
    .where(and(eq(researchArtefacts.id, a.id), sql`${researchArtefacts.inputs} ->> 'askedAt' IS NULL`))
    .returning({ id: researchArtefacts.id });
  if (!mine) throw new MakeError(`${who} was asked for this and did not confirm it, so it was not asked twice. Look in ${who} before making another.`);
}

/** Rewritten for the ear; the plain report, made speakable, when the model cannot. */
async function chaptersOf(m: Loaded, signal: AbortSignal): Promise<Chapter[]> {
  const parts: Chapter[] = m.runs.flatMap((r) => [
    { title: r.topic, text: r.answer || r.summary },
    ...r.sections.map((s) => ({ title: s.title, text: s.markdown })),
  ]).filter((p) => p.text.trim());
  if (!parts.length) parts.push({ title: m.runs[0]?.topic ?? 'What was found', text: m.findings.slice(0, 40).map((f) => f.content).join(' ') });
  try {
    const out = await askJson<{ chapters?: Array<{ title?: unknown; text?: unknown }> }>({
      role: 'deep',
      system: `You rewrite a written report to be read aloud, in British English. Short sentences, no lists, tables, links or citation marks. Keep every figure and name exactly; add nothing. You have no tools. ${UNTRUSTED_RULE}`,
      user: `${fenced('The report', parts.map((p) => `## ${p.title}\n${p.text}`).join('\n\n').slice(0, 40_000))}\n\nAnswer with JSON: {"chapters": [{"title": "...", "text": "..."}]}`,
      maxTokens: 12_000,
      signal,
    });
    const chapters = toChapters((out.chapters ?? []).map((c) => ({ title: String(c.title ?? ''), text: String(c.text ?? '') })));
    if (chapters.length) return chapters;
  } catch (err) {
    signal.throwIfAborted();
    console.warn('[research] chapters made without a model:', err instanceof Error ? err.message : err);
  }
  return toChapters(parts.map((p) => ({ title: speakable(p.title), text: p.text })));
}

async function makeDrawn(a: ResearchArtefact, m: Loaded, inputs: Inputs): Promise<Made> {
  const drawn = a.kind === 'chart' ? chartOf(m.findings, a.title)
    : a.kind === 'timeline' ? timelineOf(m.findings, a.title)
    : await graphOf(inputs.sessionIds).then((g) => networkOf(g.names, g.links, a.title));
  if (!drawn) {
    const why = a.kind === 'chart' ? 'There are not two figures of the same kind in the findings to draw.'
      : a.kind === 'timeline' ? 'There are not two dated findings to put on a timeline.'
      : 'There are not enough connected names to draw a network.';
    throw new MakeError(why);
  }
  return { content: { type: 'svg', ...drawn }, href: contentHref(a.id), note: `Drew "${a.title}"` };
}

/** Everything but a Casebook pack, which finishes later. */
async function build(a: ResearchArtefact, m: Loaded, inputs: Inputs, signal: AbortSignal): Promise<Made> {
  const made = (content: ArtefactContent): Made => ({ content, href: contentHref(a.id), note: `Made "${a.title}"` });
  if (!m.findings.length && !m.runs.some((r) => r.summary || r.answer)) throw new MakeError('There is nothing found yet to make this from.');
  switch (a.kind as ArtefactKind) {
    case 'report-md':
    case 'report-docx':
      return made({ type: 'markdown', markdown: reportMarkdown(m, { title: a.title, selected: !!inputs.factIds }) });
    case 'microsite':
      return made({ type: 'html', html: renderMicrosite(inputs.options.template as MicrositeTemplate, publicOnly(m), { title: a.title }) });
    case 'chart':
    case 'timeline':
    case 'network':
      return makeDrawn(a, m, inputs);
    case 'audio':
      return made({ type: 'chapters', chapters: await chaptersOf(m, signal) });
    case 'drawing': {
      const open = publicOnly(m);
      if (!open.findings.length) throw new MakeError('There are no findings that can be sent to be drawn.');
      await askingOnce(a, 'Linework');
      const names = await graphOf(m.runs.filter((r) => !r.private).map((r) => r.id)).then((g) => g.names);
      const drawn = await drawIt({
        ask: inputs.need ?? a.title,
        facts: open.findings.slice(0, 12).map((f) => f.content),
        labels: names.slice(0, 12).map((n) => n.name),
        shape: String(inputs.options.shape ?? 'auto'),
        motion: String(inputs.options.motion ?? 'none'),
        care: String(inputs.options.care ?? 'standard'),
      });
      return { href: drawn.href, note: 'Sent to Linework to be drawn' };
    }
    case 'draft': {
      let revise: { previous: string; note: string } | undefined;
      if (inputs.options.reviseOf) {
        const [old] = await db.select().from(researchArtefacts)
          .where(and(eq(researchArtefacts.id, String(inputs.options.reviseOf)), eq(researchArtefacts.principalId, a.principalId)));
        const content = old?.content as ArtefactContent | null;
        if (content?.type !== 'markdown') throw new MakeError('The draft to change is no longer there.');
        revise = { previous: content.markdown, note: String(inputs.options.note ?? '') };
      }
      const draft = await writeDraft({
        need: inputs.need ?? a.title,
        audience: inputs.audience,
        form: isForm(inputs.options.form) ? inputs.options.form : 'briefing',
        words: typeof inputs.options.words === 'number' ? inputs.options.words : undefined,
        findings: inOrder(m.findings, inputs.factIds),
        sources: m.sources,
        voice: !!inputs.options.voice && a.principalId === 'owner',
        revise,
        signal,
      });
      return made({ type: 'markdown', markdown: draft.markdown, unsupported: draft.unsupported, uncited: draft.unsupported });
    }
    default:
      throw new MakeError('That is not something that can be made.');
  }
}

const update = (id: string, values: Partial<typeof researchArtefacts.$inferInsert>) =>
  db.update(researchArtefacts).set({ ...values, updatedAt: new Date() }).where(eq(researchArtefacts.id, id));

/** Merged, so a share link already on the row is kept. */
const merged = (patch: Partial<Inputs>) => sql`${researchArtefacts.inputs} || ${JSON.stringify(patch)}::jsonb`;

const packHref = (slug: string) => `/projects/casebook/packs/${slug}/editor`;

async function casebook(step: ResearchStep, a: ResearchArtefact, inputs: Inputs): Promise<Made | null> {
  if (!a.externalRef) {
    const m = await loadMaterial(inputs.sessionIds, inputs.factIds);
    const open = publicOnly(m);
    if (!libraryOf(open).length) throw new MakeError('There are no findings that can be sent to Casebook.');
    await askingOnce(a, 'Casebook');
    const slug = await createPack({
      requestId: a.id,
      title: a.title,
      question: open.runs[0]?.topic ?? a.title,
      decision: inputs.need ?? '',
      capUsd: Number(inputs.options.capUsd),
      posture: String(inputs.options.posture ?? 'balanced'),
      material: open,
      pages: await pageTexts(inputs.sessionIds),
    });
    await update(a.id, { externalRef: slug, status: 'working', href: packHref(slug), inputs: merged({ usedSourceIds: m.usedSourceIds, usedFactIds: m.usedFactIds }) });
    await queuePoll(a, 1);
    return null;
  }
  const state = await packStatus(a.externalRef);
  const href = state.href ?? a.href ?? packHref(a.externalRef);
  if (/^(done|ready|complete|completed|published)$/i.test(state.status)) {
    return { href, costUsd: state.spentUsd, note: `Casebook finished "${a.title}" with ${state.claims} claims` };
  }
  if (/^(failed|error|cancelled|stopped)$/i.test(state.status)) throw new MakeError('Casebook could not finish the pack. Open it there to see why.');
  const poll = Number((step.payload as { poll?: unknown }).poll ?? 0) + 1;
  if (poll > MAX_POLLS) throw new MakeError('Casebook has not finished after several hours. Open it there to see where it is.');
  // Still being made, but not without him: said on its card, and followed in case he answers.
  const needsHim = state.status === 'waiting' ? 'Casebook has a question for you. Open it to answer.' : state.status === 'paused' ? 'Casebook has paused. Open it to see why.' : null;
  await update(a.id, { href, costUsd: state.spentUsd, error: needsHim });
  await queuePoll(a, poll);
  return null;
}

export const makeArtefact: StepHandler = async ({ step, signal }) => {
  const id = String((step.payload as { artefactId?: unknown }).artefactId ?? '');
  const [a] = await db.select().from(researchArtefacts).where(eq(researchArtefacts.id, id)).limit(1);
  if (!a) return { note: 'That was deleted before it was made', skipped: true };
  if (a.status === 'ready' || a.status === 'failed') return { note: 'Already done', skipped: true };
  const inputs = inputsOf(a);
  try {
    let made: Made | null;
    let used: Partial<Inputs> = {};
    if (a.kind === 'casebook') {
      made = await casebook(step, a, inputs);
    } else {
      await update(a.id, { status: 'working', error: null });
      const m = await loadMaterial(inputs.sessionIds, inputs.factIds);
      made = await build(a, m, inputs, signal);
      used = { usedSourceIds: m.usedSourceIds, usedFactIds: m.usedFactIds };
    }
    if (!made) return { note: `Casebook is working on "${a.title}"` };
    signal.throwIfAborted();
    await update(a.id, {
      status: 'ready', error: null, content: made.content ?? null, href: made.href ?? null, costUsd: made.costUsd ?? null,
      staleAt: null, staleReason: null, inputs: merged(used),
    });
    return { note: made.note };
  } catch (err) {
    const final = err instanceof MakeError || err instanceof CasebookError || err instanceof LineworkError;
    // Out of allowance is put back for tomorrow by the queue, so it is not a failure here.
    if (final || ((err as Error).name !== 'AllowanceSpent' && step.attempts >= MAX_ATTEMPTS)) {
      await update(a.id, { status: 'failed', error: final ? (err as Error).message : 'It could not be made. Try again.' });
    }
    if (final) throw new GiveUp((err as Error).message);
    throw err;
  }
};

/** Make it again from what is there now. A Casebook pack is not remade: that would spend twice. */
export async function remake(a: ResearchArtefact): Promise<ResearchArtefact> {
  if (a.kind === 'casebook') throw new MakeError('Open the pack in Casebook to run it again.', 409);
  if (a.status !== 'ready' && a.status !== 'failed') throw new MakeError('It is still being made.', 409);
  const [row] = await db
    .update(researchArtefacts)
    .set({ status: 'queued', error: null, updatedAt: new Date(), inputs: merged({ askedAt: null }) })
    .where(eq(researchArtefacts.id, a.id))
    .returning();
  await queueStep(a.id, `make:${a.id}:${Date.now()}`);
  return row;
}

// ---- Out of date ------------------------------------------------------------

const textArray = (values: string[]) => sql`ARRAY[${sql.join(values.map((v) => sql`${v}`), sql`, `)}]::text[]`;

/** Everything made from any of these pages or findings is out of date, for the reason given. */
export async function markStale(used: { sourceIds?: string[]; factIds?: string[] }, reason: string): Promise<number> {
  let n = 0;
  for (const [key, values] of [['usedSourceIds', used.sourceIds], ['usedFactIds', used.factIds]] as const) {
    if (!values?.length) continue;
    const rows = await db
      .update(researchArtefacts)
      .set({ staleAt: new Date(), staleReason: reason.slice(0, 300) })
      .where(and(isNull(researchArtefacts.staleAt), sql`jsonb_exists_any(coalesce(${researchArtefacts.inputs} -> ${key}, '[]'::jsonb), ${textArray(values)})`))
      .returning({ id: researchArtefacts.id });
    n += rows.length;
  }
  return n;
}

/** Look for what has happened since each was made, for whoever did not say at the time. */
export async function refreshStale(rows: ResearchArtefact[]): Promise<ResearchArtefact[]> {
  const out: ResearchArtefact[] = [];
  for (const a of rows) {
    const { usedFactIds = [], usedSourceIds = [] } = inputsOf(a);
    let reason: string | null = null;
    if (!a.staleAt && a.status === 'ready') {
      if (usedFactIds.length) {
        const [gone] = await db.select({ id: facts.id }).from(facts)
          .where(and(inArray(facts.id, usedFactIds), sql`${facts.dismissedAt} IS NOT NULL`)).limit(1);
        if (gone) reason = 'A finding it used has since been dismissed.';
      }
      if (!reason && usedSourceIds.length) {
        const [changed] = await db.select({ id: sources.id }).from(sources)
          .innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
          .innerJoin(researchWatches, eq(researchWatches.documentId, researchDocuments.id))
          .where(and(inArray(sources.id, usedSourceIds), sql`${researchWatches.lastChangedAt} > ${a.updatedAt.toISOString()}::timestamptz`))
          .limit(1);
        if (changed) reason = 'A page it used has since changed.';
      }
    }
    if (!reason) {
      out.push(a);
      continue;
    }
    const [row] = await db.update(researchArtefacts).set({ staleAt: new Date(), staleReason: reason }).where(eq(researchArtefacts.id, a.id)).returning();
    out.push(row);
  }
  return out;
}

// ---- Reading, sharing, removing ---------------------------------------------

export async function getArtefact(id: string): Promise<ResearchArtefact | null> {
  const [row] = await db.select().from(researchArtefacts).where(eq(researchArtefacts.id, id)).limit(1);
  return row ?? null;
}

export async function listArtefacts(o: { sessionId?: string; principalId?: string; kind?: string }): Promise<ResearchArtefact[]> {
  const rows = await db
    .select()
    .from(researchArtefacts)
    .where(and(
      o.sessionId ? eq(researchArtefacts.sessionId, o.sessionId) : undefined,
      o.principalId ? eq(researchArtefacts.principalId, o.principalId) : undefined,
      o.kind ? eq(researchArtefacts.kind, o.kind) : undefined,
    ))
    .orderBy(desc(researchArtefacts.createdAt))
    .limit(100);
  return refreshStale(rows);
}

/** What a client is told: everything but the content itself and the share hash. */
export function cardOf(a: ResearchArtefact) {
  const inputs = inputsOf(a);
  const content = a.content as ArtefactContent | null;
  return {
    id: a.id, sessionId: a.sessionId, sessionIds: inputs.sessionIds, kind: a.kind, title: a.title, status: a.status, href: a.href,
    error: a.error, costUsd: a.costUsd, shared: !!inputs.share,
    stale: a.staleAt ? (a.staleReason ?? 'Something it used has changed.') : null,
    unsupported: content?.type === 'markdown' ? (content.unsupported ?? []) : [],
    createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
    preview: previewOf(content),
  };
}

export async function deleteArtefact(id: string): Promise<void> {
  await db.delete(researchArtefacts).where(eq(researchArtefacts.id, id));
}

/** Only the page is made to be shown to others. The link is returned once; only its hash is kept. */
export async function shareArtefact(a: ResearchArtefact): Promise<string> {
  if (a.kind !== 'microsite' || a.status !== 'ready') throw new MakeError('Only a finished page can be shared.', 409);
  const token = generateShareToken();
  await update(a.id, { inputs: merged({ share: { hash: hashShareToken(token), at: new Date().toISOString() } }) });
  return token;
}

export async function unshareArtefact(id: string): Promise<void> {
  await update(id, { inputs: merged({ share: null }) });
}

export async function findSharedArtefact(token: string): Promise<ResearchArtefact | null> {
  if (typeof token !== 'string' || token.length < 20) return null;
  const [row] = await db
    .select()
    .from(researchArtefacts)
    .where(and(sql`${researchArtefacts.inputs} #>> '{share,hash}' = ${hashShareToken(token)}`, eq(researchArtefacts.kind, 'microsite'), eq(researchArtefacts.status, 'ready')))
    .limit(1);
  return row ?? null;
}

/** A made page may show itself and nothing more: no script, no network, no origin. */
const SERVED_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'";
const slugOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'research';

export async function serveArtefact(a: ResearchArtefact, o: { download?: boolean } = {}): Promise<Response> {
  const content = a.content as ArtefactContent | null;
  if (a.status !== 'ready' || !content) throw new MakeError(a.status === 'failed' ? (a.error ?? 'It could not be made.') : 'It is not ready yet.', 409);
  let body: string | Uint8Array<ArrayBuffer>;
  let type: string;
  let ext: string;
  let download = !!o.download;
  if (content.type === 'html') [body, type, ext] = [content.html, 'text/html; charset=utf-8', 'html'];
  else if (content.type === 'svg') [body, type, ext] = [content.svg, 'image/svg+xml; charset=utf-8', 'svg'];
  else if (content.type === 'chapters') [body, type, ext] = [JSON.stringify({ chapters: content.chapters }), 'application/json', 'json'];
  else if (a.kind === 'report-docx') {
    [body, type, ext] = [new Uint8Array(await markdownDocx(content.markdown)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'];
    download = true;
  } else [body, type, ext] = [content.markdown, 'text/markdown; charset=utf-8', 'md'];
  return new Response(body, {
    headers: {
      'Content-Type': type,
      'Content-Security-Policy': SERVED_CSP,
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'private, no-store',
      ...(download ? { 'Content-Disposition': `attachment; filename="${slugOf(a.title)}.${ext}"` } : {}),
    },
  });
}
