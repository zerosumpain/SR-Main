/**
 * Handing findings to Casebook (its side is src/lib/server/handover.ts there).
 * A Casebook without those routes answers 404, which is said as such. Nothing
 * that came from the owner's files is ever sent.
 */
import { and, eq, inArray, isNotNull, like } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchDocuments, sources } from '$lib/db/schema';
import { ExtractedAppError, getFromExtracted, postToExtracted } from '$lib/server/extracted-app';
import { clip, type Material } from './material';

export class CasebookError extends Error {}

const NOT_YET = 'Casebook has not been updated to take this yet.';

async function ask<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (err instanceof ExtractedAppError) {
      if (/returned 404/.test(err.message)) throw new CasebookError(NOT_YET);
      if (/returned 4\d\d/.test(err.message)) throw new CasebookError(`Casebook would not take it: ${err.detail ?? 'no reason was given'}`);
    }
    throw err;
  }
}

/** The most of one page, and of all of them together, that is sent. */
const PAGE_CHARS = 60_000;
const ALL_CHARS = 2_000_000;

/** The stored words of the runs' web pages, by address. Casebook keeps them to itself, as we do. */
export async function pageTexts(sessionIds: string[]): Promise<Map<string, string>> {
  if (!sessionIds.length) return new Map();
  const rows = await db
    .select({ url: sources.url, text: researchDocuments.text })
    .from(sources)
    .innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
    .where(and(inArray(sources.sessionId, sessionIds), like(sources.url, 'http%'), isNotNull(researchDocuments.text)));
  return new Map(rows.map((r) => [r.url, r.text!]));
}

/**
 * One entry for each page that yielded a finding, in the page's own words where
 * we hold them, because Casebook keeps a claim only when it can find the quote.
 */
export function libraryOf(m: Material, pages: ReadonlyMap<string, string> = new Map()) {
  let left = ALL_CHARS;
  return m.sources.flatMap((s) => {
    const found = m.findings.filter((f) => f.cites.includes(s.n) || f.against.includes(s.n));
    if (!found.length || left <= 0) return [];
    const noted = found
      .map((f) => [...(f.cites.includes(s.n) ? [f.content] : []), ...f.quotes.filter((q) => q.n === s.n).map((q) => `"${clip(q.text)}"`)].join('\n'))
      .join('\n\n')
      .slice(0, 20_000);
    // The page alone when we have it: our own wording must not be quoted back as if the page said it.
    const text = (pages.get(s.url)?.trim() || noted).slice(0, Math.min(PAGE_CHARS, left));
    left -= text.length;
    return [{ title: s.title, text, publisher: s.publisher ?? '', url: s.url, dateLabel: s.date?.slice(0, 10) ?? '' }];
  }).slice(0, 80);
}

/** `requestId` is for Casebook to know a repeat by. We never ask twice ourselves: see `askingCasebook`. */
export async function createPack(o: { requestId: string; title: string; question: string; decision: string; capUsd: number; posture: string; material: Material; pages: ReadonlyMap<string, string> }): Promise<string> {
  const library = libraryOf(o.material, o.pages);
  const out = await ask(() =>
    postToExtracted<{ slug?: unknown }>('casebook', '/projects/casebook/api/packs', {
      requestId: o.requestId, title: o.title, question: o.question, decision: o.decision, capUsd: o.capUsd, posture: o.posture, library,
    }, { timeoutMs: 30_000 }),
  );
  if (typeof out.slug !== 'string' || !/^[\w-]{1,120}$/.test(out.slug)) throw new CasebookError('Casebook did not say which pack it made.');
  return out.slug;
}

/** Only ever an address inside Casebook. */
const hrefOf = (v: unknown): string | null => (typeof v === 'string' && /^\/projects\/casebook\/[\w/-]+$/.test(v) ? v : null);

/** `ready` once only sharing is left; `waiting` and `paused` need the owner, in Casebook. */
export interface PackStatus { status: string; claims: number; spentUsd: number; href: string | null }

export async function packStatus(slug: string): Promise<PackStatus> {
  const out = await ask(() => getFromExtracted<Record<string, unknown>>('casebook', `/projects/casebook/api/packs/${encodeURIComponent(slug)}/status`, { timeoutMs: 15_000 }));
  return { status: String(out.status ?? ''), claims: Number(out.claims) || 0, spentUsd: Number(out.spentUsd) || 0, href: hrefOf(out.href) };
}

export async function drawIt(o: { requestId: string; ask: string; facts: string[]; labels: string[]; shape: string; motion: string; care: string }): Promise<{ run: string; href: string }> {
  const out = await ask(() => postToExtracted<{ run?: unknown; href?: unknown }>('casebook', '/projects/casebook/svg/api/draw', o, { timeoutMs: 30_000 }));
  if (typeof out.run !== 'string' || !out.run) throw new CasebookError('Casebook did not say where the drawing is.');
  return { run: out.run, href: hrefOf(out.href) ?? `/projects/casebook/svg/runs/${encodeURIComponent(out.run)}` };
}
