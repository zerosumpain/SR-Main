/** GDELT: world news coverage of the last three months. It allows one request every five seconds. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, isoDate, plain, tidy, webUrl } from './text';

interface Article { url?: string; title?: string; seendate?: string; domain?: string }

/** `20261229T201500Z` */
const seen = (s?: string) => isoDate(s?.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'));
const stamp = (d: Date) => d.toISOString().replace(/\D/g, '').slice(0, 14);
const WINDOW_MS = 89 * 86_400_000;

export function parseGdelt(body: { articles?: Article[] }, o: { limit: number; since?: Date }) {
  // No matches comes back as `{}`.
  if (!body || typeof body !== 'object' || (body.articles !== undefined && !Array.isArray(body.articles))) throw unreadable('GDELT');
  return tidy(
    (body.articles ?? []).map((a) => ({
      url: webUrl(a.url) ?? '',
      title: plain(a.title, 300) ?? '',
      publisher: plain(a.domain, 120),
      publishedAt: seen(a.seendate),
    })),
    o,
  );
}

export const gdelt: SourceAdapter = {
  id: 'gdelt',
  label: 'World news (GDELT)',
  paid: false,
  minGapMs: 5_000,
  async search(q, o) {
    const p = new URLSearchParams({ query: q, mode: 'artlist', format: 'json', maxrecords: String(clamp(o.limit)), sort: 'hybridrel' });
    if (o.since) {
      p.set('startdatetime', stamp(new Date(Math.max(o.since.getTime(), Date.now() - WINDOW_MS))));
      p.set('enddatetime', stamp(new Date()));
    }
    return parseGdelt(await fetchJson(`https://api.gdeltproject.org/api/v2/doc/doc?${p}`, { label: 'GDELT', minGapMs: this.minGapMs, signal: o.signal, timeoutMs: 30_000 }), o);
  },
};
