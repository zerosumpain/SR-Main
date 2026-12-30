/** Stack Overflow, through the Stack Exchange API (no key: a small daily quota per address). */
import type { SourceAdapter } from './adapter';
import { fetchJson, holdHost, unreadable } from './http';
import { clamp, isoDate, plain, tidy, webUrl } from './text';

interface Question { link?: string; title?: string; body?: string; creation_date?: number; content_license?: string; is_answered?: boolean; answer_count?: number; owner?: { display_name?: string } }

export function parseStackExchange(body: { items?: Question[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.items)) throw unreadable('Stack Overflow');
  return tidy(
    body.items.map((i) => ({
      url: webUrl(i.link) ?? '',
      title: plain(i.title, 300) ?? '',
      publisher: 'Stack Overflow',
      author: plain(i.owner?.display_name, 80),
      publishedAt: isoDate(typeof i.creation_date === 'number' ? i.creation_date * 1_000 : undefined),
      summary: plain(i.body),
      licence: plain(i.content_license, 40),
    })),
    o,
  );
}

export const stackexchange: SourceAdapter = {
  id: 'stackexchange',
  label: 'Stack Overflow',
  paid: false,
  minGapMs: 1_000,
  async search(q, o) {
    const p = new URLSearchParams({ q, site: 'stackoverflow', order: 'desc', sort: 'relevance', pagesize: String(clamp(o.limit)), filter: 'withbody' });
    if (o.since) p.set('fromdate', String(Math.floor(o.since.getTime() / 1_000)));
    const url = `https://api.stackexchange.com/2.3/search/advanced?${p}`;
    const body = await fetchJson<{ items?: Question[]; backoff?: number }>(url, { label: 'Stack Overflow', minGapMs: this.minGapMs, signal: o.signal });
    // Ignoring `backoff` gets the address blocked.
    if (typeof body.backoff === 'number') holdHost(url, body.backoff * 1_000);
    return parseStackExchange(body, o);
  },
};
