/** Europe PMC: medical and life-science research. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, day, isoDate, plain, tidy } from './text';

interface Result { id?: string; source?: string; doi?: string; title?: string; authorString?: string; abstractText?: string; firstPublicationDate?: string; license?: string; journalInfo?: { journal?: { title?: string } } }

export function parseEuropePmc(body: { resultList?: { result?: Result[] } }, o: { limit: number; since?: Date }) {
  const rows = body?.resultList?.result;
  if (!Array.isArray(rows)) throw unreadable('Europe PMC');
  return tidy(
    rows.map((r) => ({
      url: r.doi ? `https://doi.org/${r.doi}` : r.id && r.source ? `https://europepmc.org/article/${encodeURIComponent(r.source)}/${encodeURIComponent(r.id)}` : '',
      title: plain(r.title, 300) ?? '',
      publisher: plain(r.journalInfo?.journal?.title, 160) ?? 'Europe PMC',
      author: plain(r.authorString, 300),
      publishedAt: isoDate(r.firstPublicationDate),
      kind: 'paper' as const,
      summary: plain(r.abstractText),
      licence: plain(r.license, 80),
    })),
    o,
  );
}

export const europepmc: SourceAdapter = {
  id: 'europepmc',
  label: 'Medical research (Europe PMC)',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const query = o.since ? `(${q}) AND FIRST_PDATE:[${day(o.since)} TO 3000-01-01]` : q;
    const p = new URLSearchParams({ query, format: 'json', resultType: 'core', pageSize: String(clamp(o.limit)) });
    return parseEuropePmc(await fetchJson(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?${p}`, { label: 'Europe PMC', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
