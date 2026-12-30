/**
 * Research as it is sent to the iPhone app (`/api/native/research`). One
 * projection of what the pages read, cut to what a narrow screen draws: long
 * page text and made content are fetched on their own.
 *
 * What a member may not be shown (what a run spent, or may spend, and what a
 * made thing cost) is left out HERE, so no route has to remember to.
 *
 * Additive only: an installed app must keep decoding it. PURE.
 */
import type { ResearchCheck } from '$lib/db/schema';
import { recipeFor } from '$lib/research/kinds';
import { VERDICT_WORDS, wayWords } from '$lib/components/research/board/words';
import { numbersOf, standingCounts, standingLabel } from '$lib/components/research/run/logic';
import { KIND_WORDS, stateWords } from '$lib/components/research/studio/words';
import type { cardOf } from './make.server';
import type { BoardView, RunCard, RunView, sourceView } from './view.server';
import { RESEARCH_KINDS, type ArtefactContent } from './types';

/** Who is reading, and what that lets the phone offer. */
export interface Reader {
  owner: boolean;
}

export const KINDS_FOR_PHONE = RESEARCH_KINDS.map((id) => ({ id, label: recipeFor(id).label, blurb: recipeFor(id).blurb }));

export function runRow(c: RunCard, reader: Reader) {
  return {
    id: c.id,
    topic: c.topic,
    way: wayWords(c),
    status: c.status,
    live: c.live,
    sentence: c.sentence,
    summary: c.summary,
    createdAt: c.createdAt,
    completedAt: c.completedAt,
    newCount: c.newCount,
    sources: c.sources,
    findings: c.findings,
    /** Links and questions can be added to it. */
    canAdd: reader.owner && c.engine === 'steps',
  };
}

export function boardWire(board: BoardView, reader: Reader) {
  const row = (c: RunCard) => runRow(c, reader);
  return {
    lead: board.lead ? { run: row(board.lead.card), headline: board.lead.headline, body: board.lead.body, material: board.lead.material, at: board.lead.at } : null,
    live: board.live.map(row),
    recent: board.recent.map(row),
    total: board.library.total,
  };
}

const QUICK_WAYS = [
  { id: 'instant', label: 'Quick answer', gets: 'A short answer from what the model already knows.' },
  { id: 'scan', label: 'Scan', gets: 'One round of searching, written up with its sources.' },
  { id: 'brief', label: 'Brief', gets: 'A fuller cited write-up, while you wait.' },
];
const LONG_WAYS = [
  { id: 'once', label: 'Look into it', gets: 'Reads widely, tests what it finds and says what is still open.' },
  { id: 'standing', label: 'Keep looking', gets: 'Does the same, then comes back to see what has changed.' },
];

/** The ways the server will let this reader start, in the question box's words. */
export function waysFor(reader: Reader, takes: (id: string) => string) {
  return [...QUICK_WAYS, ...(reader.owner ? LONG_WAYS : [])].map((w) => ({
    ...w,
    long: w.id === 'once' || w.id === 'standing',
    takes: takes(w.id),
  }));
}

/** A web address, or null: a `drive:` key is not something a phone can open. */
const webUrl = (url: string): string | null => (/^https?:\/\//i.test(url) ? url : null);

const PAID = /\bpaid\b/i;
const UPDATES_WITH_RUN = 20;
const STEPS_WITH_RUN = 30;

export function runWire(run: RunView, o: Reader & { canWrite: boolean; ownRun: boolean }) {
  const steps = run.engine === 'steps';
  const stopping = run.now === 'Stopping';
  const write = o.canWrite;
  return {
    id: run.id,
    topic: run.topic,
    way: wayWords(run),
    mode: run.mode,
    engine: run.engine,
    status: run.status,
    live: run.live,
    sentence: run.sentence,
    now: run.now,
    error: run.error,
    goals: run.goals,
    createdAt: run.createdAt,
    completedAt: run.completedAt,
    elapsedMs: run.elapsedMs,
    round: run.round,
    nextRoundAt: run.nextRoundAt,
    endsAt: run.endsAt,
    everyHours: run.cadenceHours,
    parent: run.parent,
    can: {
      pause: write && steps && !stopping && (run.status === 'working' || run.status === 'resting' || run.status === 'draft'),
      resume: write && (run.status === 'paused' || (!steps && (run.status === 'failed' || run.status === 'cancelled'))),
      stop: write && run.live && !stopping,
      add: o.owner && write && steps && !stopping,
      followUp: write && (o.owner || (o.ownRun && !steps && !run.live)),
      watch: o.owner && write,
      make: o.owner && write,
      dismiss: write,
      delete: write,
    },
    counts: run.counts,
    report: run.report,
    /** "How sure": how many findings stand each way. */
    standings: standingCounts(run.findings).map(({ id, label, n }) => ({ id, label, n })),
    /** What each [n] in the answer is. */
    refs: run.sources.map((s) => ({ number: s.number, sourceId: s.id, title: s.title, publisher: s.publisher, url: webUrl(s.url) })),
    updates: run.updates.slice(0, UPDATES_WITH_RUN),
    things: run.artefacts.map((a) => ({
      id: a.id, kind: a.kind, kindLabel: KIND_WORDS[a.kind] ?? 'Made', title: a.title, status: a.status,
      statusWords: stateWords(a), error: a.error, stale: a.stale,
    })),
    watches: run.watches.map((w) => ({
      id: w.id,
      sourceId: run.sources.find((s) => s.url === w.url)?.id ?? null,
      title: w.title,
      url: webUrl(w.url),
      status: w.status,
      everyHours: w.everyHours,
      important: w.important,
      lastCheckedAt: w.lastCheckedAt,
      lastChangedAt: w.lastChangedAt,
      error: w.error,
    })),
    ran: {
      rounds: run.round,
      documents: run.used.documents,
      steps: run.steps.filter((s) => o.owner || !PAID.test(s.note)).slice(0, STEPS_WITH_RUN),
      searches: run.leads.slice(-STEPS_WITH_RUN).map((l) => ({ query: l.query, status: l.status, reason: o.owner || !PAID.test(l.reason ?? '') ? l.reason : null })),
      used: o.owner ? { paidSearches: run.used.paidSearches, paidToday: run.used.paidToday, modelCalls: run.used.modelCalls, modelToday: run.used.modelToday } : null,
      limits: o.owner ? run.limits : null,
    },
  };
}

export function findingWire(f: RunView['findings'][number]) {
  const { backing, against } = numbersOf(f);
  return {
    id: f.id,
    text: f.content,
    standing: f.standing,
    standingLabel: standingLabel(f.standing),
    dismissed: f.dismissed,
    isCounter: f.isCounter,
    round: f.round,
    eventDate: f.eventDate,
    backing,
    against,
    quotes: f.evidence.map((e) => ({ sourceId: e.sourceId, number: e.number, stance: e.stance, quote: e.quote })),
  };
}

export function sourceRow(s: RunView['sources'][number], reader: Reader) {
  return {
    id: s.id,
    number: s.number,
    title: s.title,
    publisher: s.publisher,
    url: webUrl(s.url),
    isFile: s.url.startsWith('drive:'),
    kind: s.kind,
    addedBy: s.addedBy,
    readState: s.readState,
    publishedAt: s.publishedAt,
    fetchedAt: s.fetchedAt,
    isNew: s.isNew,
    findings: s.findings,
    watched: s.watched,
    /** The kept text is the owner's alone. */
    hasText: reader.owner && s.hasText,
    driveFileId: reader.owner ? s.driveFileId : null,
  };
}

/** A page's kept text past this is read on the web. */
export const TEXT_CAP = 100_000;

export function sourceDetailWire(
  s: NonNullable<Awaited<ReturnType<typeof sourceView>>>,
  o: Reader & { canWrite: boolean; watched: boolean; hasText: boolean },
) {
  const file = s.url.startsWith('drive:');
  const text = o.owner ? s.text : null;
  return {
    id: s.id,
    number: s.number,
    title: s.title,
    publisher: s.publisher,
    author: s.author,
    url: webUrl(s.url),
    isFile: file,
    publishedAt: s.publishedAt,
    fetchedAt: s.fetchedAt,
    snippet: s.snippet,
    quotes: s.quotes.map((q) => ({ factId: q.factId, finding: q.finding, stance: q.stance, quote: q.quote })),
    hasText: o.owner && o.hasText,
    /** Only when asked for with `?text=1`, and only to the owner. */
    text: text === null ? null : text.slice(0, TEXT_CAP),
    textCut: !!text && text.length > TEXT_CAP,
    watched: o.watched,
    can: { watch: o.owner && o.canWrite && !file, keep: o.owner && o.canWrite },
  };
}

export function thingWire(t: ReturnType<typeof cardOf>, o: Reader & { canWrite: boolean }) {
  const done = t.status === 'ready' || t.status === 'failed';
  return {
    id: t.id,
    runId: t.sessionId,
    runIds: t.sessionIds,
    kind: t.kind,
    kindLabel: KIND_WORDS[t.kind] ?? 'Made',
    title: t.title,
    status: t.status,
    statusWords: stateWords(t),
    error: t.error,
    stale: t.stale,
    unsupported: t.unsupported,
    shared: t.shared,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    preview: t.preview,
    costUsd: o.owner ? t.costUsd : null,
    can: {
      remake: o.owner && o.canWrite && done && t.kind !== 'casebook',
      delete: o.canWrite,
      share: o.owner && o.canWrite && t.kind === 'microsite' && t.status === 'ready',
      drive: o.owner && o.canWrite && t.status === 'ready',
    },
  };
}

const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
const HEAD = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width, initial-scale=1">`;

/** A made page or drawing as one document a web view can hold: no scripts, no network. The app also turns JavaScript off. */
export function safePage(html: string, kind: 'html' | 'svg'): string {
  if (kind === 'svg') return `<!doctype html><html><head><meta charset="utf-8">${HEAD}<style>body{margin:0;background:#fff}svg{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
  // Ahead of anything of the page's own, so nothing it says can come first.
  const at = /<head[^>]*>/i.exec(html);
  return at ? `${html.slice(0, at.index + at[0].length)}${HEAD}${html.slice(at.index + at[0].length)}` : `${HEAD}${html}`;
}

export type PhoneContent =
  | { type: 'page'; html: string; alt: string | null }
  | { type: 'markdown'; markdown: string; unsupported: string[] }
  | { type: 'chapters'; chapters: Array<{ title: string; text: string }> }
  /** It lives on the site (a Casebook pack or drawing): open `path` there. */
  | { type: 'link'; path: string }
  | null;

export function contentWire(a: { status: string; content: unknown; href: string | null }): PhoneContent {
  const content = a.content as ArtefactContent | null;
  if (!content) return a.href && !a.href.startsWith('/api/') ? { type: 'link', path: a.href } : null;
  if (a.status !== 'ready') return null;
  if (content.type === 'html') return { type: 'page', html: safePage(content.html, 'html'), alt: null };
  if (content.type === 'svg') return { type: 'page', html: safePage(content.svg, 'svg'), alt: content.alt };
  if (content.type === 'markdown') return { type: 'markdown', markdown: content.markdown, unsupported: content.unsupported ?? [] };
  return content.type === 'chapters' ? { type: 'chapters', chapters: content.chapters } : null;
}

export function checkWire(c: ResearchCheck) {
  return {
    id: c.id,
    claim: c.claim,
    status: c.status,
    verdict: c.verdict,
    verdictLabel: c.status === 'done' && c.verdict ? (VERDICT_WORDS[c.verdict] ?? null) : null,
    summary: c.summary,
    evidence: (Array.isArray(c.evidence) ? c.evidence : []) as Array<{ url: string; title: string; publisher: string | null; stance: string; quote: string }>,
    runId: c.sessionId,
    error: c.error,
    createdAt: c.createdAt.toISOString(),
    checkedAt: c.checkedAt?.toISOString() ?? null,
  };
}

/** One page of a list, and where the next one starts. */
export function pageOf<T>(all: T[], offset: number, limit: number) {
  const items = all.slice(offset, offset + limit);
  return { items, total: all.length, next: offset + items.length < all.length ? offset + items.length : null };
}
