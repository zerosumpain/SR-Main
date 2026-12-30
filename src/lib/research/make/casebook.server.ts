/**
 * Handing findings to Casebook. These routes are Casebook's to add: until they
 * exist the answer is a 404, which is said as such. Nothing that came from the
 * owner's files is ever sent.
 */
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

/** One entry for each page that yielded a finding: what was found on it, and short quotations. */
export function libraryOf(m: Material) {
  return m.sources.flatMap((s) => {
    const found = m.findings.filter((f) => f.cites.includes(s.n));
    if (!found.length) return [];
    const text = found
      .map((f) => [f.content, ...f.quotes.filter((q) => q.n === s.n).map((q) => `"${clip(q.text)}"`)].join('\n'))
      .join('\n\n')
      .slice(0, 20_000);
    return [{ kind: 'text' as const, title: s.title, text, publisher: s.publisher ?? '', url: s.url, dateLabel: s.date?.slice(0, 10) ?? '' }];
  }).slice(0, 80);
}

/** `requestId` is for Casebook to know a repeat by. We never ask twice ourselves: see `askingCasebook`. */
export async function createPack(o: { requestId: string; title: string; question: string; decision: string; capUsd: number; posture: string; material: Material }): Promise<string> {
  const library = libraryOf(o.material);
  const out = await ask(() =>
    postToExtracted<{ slug?: unknown }>('casebook', '/projects/casebook/api/packs', {
      requestId: o.requestId, title: o.title, question: o.question, decision: o.decision, capUsd: o.capUsd, posture: o.posture, library, start: true,
    }, { timeoutMs: 30_000 }),
  );
  if (typeof out.slug !== 'string' || !/^[\w-]{1,120}$/.test(out.slug)) throw new CasebookError('Casebook did not say which pack it made.');
  return out.slug;
}

export interface PackStatus { status: string; claims: number; spentUsd: number; href: string | null }

export async function packStatus(slug: string): Promise<PackStatus> {
  const out = await ask(() => getFromExtracted<Record<string, unknown>>('casebook', `/projects/casebook/api/packs/${encodeURIComponent(slug)}/status`, { timeoutMs: 15_000 }));
  const href = typeof out.href === 'string' && /^\/projects\/casebook[/?]/.test(out.href) ? out.href : null;
  return { status: String(out.status ?? ''), claims: Number(out.claims) || 0, spentUsd: Number(out.spentUsd) || 0, href };
}

export async function drawIt(o: { requestId: string; ask: string; facts: string[]; labels: string[]; shape: string; motion: string; care: string }): Promise<string> {
  const out = await ask(() => postToExtracted<{ run?: unknown }>('casebook', '/projects/casebook/svg/api/draw', o, { timeoutMs: 30_000 }));
  const run = typeof out.run === 'string' ? out.run : typeof (out.run as { id?: unknown })?.id === 'string' ? (out.run as { id: string }).id : '';
  if (!run) throw new CasebookError('Casebook did not say where the drawing is.');
  return run;
}
