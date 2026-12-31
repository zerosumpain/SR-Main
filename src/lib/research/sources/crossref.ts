/** Crossref: the register of published research and its DOIs. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, day, isoDate, plain, tidy } from './text';

interface Work {
  DOI?: string;
  title?: string[];
  author?: Array<{ given?: string; family?: string; name?: string }>;
  abstract?: string;
  publisher?: string;
  'container-title'?: string[];
  published?: { 'date-parts'?: number[][] };
  license?: Array<{ URL?: string }>;
}

function published(w: Work): string | undefined {
  const [y, m, d] = w.published?.['date-parts']?.[0] ?? [];
  return y ? isoDate(Date.UTC(y, (m ?? 1) - 1, d ?? 1)) : undefined;
}

export function parseCrossref(body: { message?: { items?: Work[] } }, o: { limit: number; since?: Date }) {
  const items = body?.message?.items;
  if (!Array.isArray(items)) throw unreadable('Crossref');
  return tidy(
    items.map((w) =>
      w.DOI
        ? {
            url: `https://doi.org/${w.DOI}`,
            title: plain(w.title?.[0], 300) ?? '',
            publisher: plain(w['container-title']?.[0] ?? w.publisher, 160),
            author: plain((w.author ?? []).slice(0, 5).map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean).join(', '), 300),
            publishedAt: published(w),
            kind: 'paper' as const,
            summary: plain(w.abstract),
            licence: plain(w.license?.[0]?.URL, 200),
          }
        : null,
    ),
    o,
  );
}

export const crossref: SourceAdapter = {
  id: 'crossref',
  label: 'Published research (Crossref)',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const p = new URLSearchParams({ query: q, rows: String(clamp(o.limit)), select: 'DOI,title,author,abstract,publisher,container-title,published,license' });
    if (o.since) p.set('filter', `from-pub-date:${day(o.since)}`);
    return parseCrossref(await fetchJson(`https://api.crossref.org/works?${p}`, { label: 'Crossref', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
