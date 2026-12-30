/** GOV.UK's own search. https://www.gov.uk/api/search.json */
import type { SourceAdapter } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, day, isoDate, plain, tidy, webUrl } from './text';

interface Result {
  title?: string;
  link?: string;
  description?: string;
  public_timestamp?: string;
  organisations?: Array<{ title?: string }>;
}

export function parseGovUk(body: { results?: Result[] }, o: { limit: number; since?: Date }) {
  if (!Array.isArray(body?.results)) throw unreadable('GOV.UK search');
  return tidy(
    body.results.map((r) => ({
      url: webUrl(r.link, 'https://www.gov.uk') ?? '',
      title: plain(r.title, 300) ?? '',
      publisher: plain(r.organisations?.[0]?.title, 120) ?? 'GOV.UK',
      publishedAt: isoDate(r.public_timestamp),
      summary: plain(r.description),
      licence: 'Open Government Licence v3.0',
    })),
    o,
  );
}

export const govuk: SourceAdapter = {
  id: 'govuk',
  label: 'GOV.UK',
  paid: false,
  minGapMs: 500,
  async search(q, o) {
    const p = new URLSearchParams({ q, count: String(clamp(o.limit)), fields: 'title,link,description,public_timestamp,organisations' });
    if (o.since) p.set('filter_public_timestamp', `from:${day(o.since)}`);
    return parseGovUk(await fetchJson(`https://www.gov.uk/api/search.json?${p}`, { label: 'GOV.UK search', minGapMs: this.minGapMs, signal: o.signal }), o);
  },
};
