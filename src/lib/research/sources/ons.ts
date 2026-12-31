/** The Office for National Statistics search API. */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, isoDate, plain, tidy, webUrl } from './text';

interface Item { title?: string; uri?: string; summary?: string; release_date?: string; type?: string }

export function parseOns(body: { items?: Item[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.items)) throw unreadable('The ONS search');
  return tidy(
    body.items.map((i) => ({
      url: i.uri?.startsWith('/') ? (webUrl(i.uri, 'https://www.ons.gov.uk') ?? '') : '',
      title: plain(i.title, 300) ?? '',
      publisher: 'Office for National Statistics',
      publishedAt: isoDate(i.release_date),
      kind: /dataset|timeseries/.test(i.type ?? '') ? ('data' as const) : ('page' as const),
      summary: plain(i.summary),
      licence: 'Open Government Licence v3.0',
    })),
    o,
  );
}

export const ons: SourceAdapter = {
  id: 'ons',
  label: 'ONS statistics',
  paid: false,
  minGapMs: 500,
  async search(q, o) {
    const p = new URLSearchParams({ q, limit: String(clamp(o.limit)) });
    return parseOns(await fetchJson(`https://api.beta.ons.gov.uk/v1/search?${p}`, { label: 'The ONS search', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
